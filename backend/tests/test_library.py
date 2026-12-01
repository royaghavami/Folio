import pymupdf


def test_health_and_empty_dashboard(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    dashboard = client.get("/api/dashboard")
    assert dashboard.status_code == 200
    body = dashboard.json()
    assert body["counts"]["resources"] == 0
    assert body["to_read"] == []


def test_create_edit_status_search_and_survive_restart(client, settings):
    created = client.post(
        "/api/resources",
        json={
            "title": "ECMP load balancing in clos fabrics",
            "type": "conference_paper",
            "year": 2021,
            "authors": ["Ada Lovelace"],
            "keywords": ["ECMP"],
            "reading_status": "to_read",
            "abstract": "A paper about equal-cost multipath.",
        },
    )
    assert created.status_code == 200, created.text
    resource = created.json()
    assert resource["field_origins"]["title"] == "manual"
    resource_id = resource["id"]

    updated = client.patch(
        f"/api/resources/{resource_id}",
        json={"reading_status": "reading", "reading_progress": 40, "rating": 4},
    )
    assert updated.status_code == 200
    assert updated.json()["reading_status"] == "reading"
    assert updated.json()["field_origins"]["title"] == "manual"

    found = client.get("/api/search", params={"q": "ecmp"})
    assert found.status_code == 200
    assert found.json()["items"][0]["entity_id"] == resource_id

    listed = client.get("/api/resources", params={"q": "clos", "status": "reading"})
    assert listed.json()["total"] == 1

    from app.main import create_app
    from fastapi.testclient import TestClient

    with TestClient(create_app(settings)) as restarted:
        again = restarted.get(f"/api/resources/{resource_id}")
        assert again.status_code == 200
        assert again.json()["reading_progress"] == 40


def test_collections_tags_projects_and_multiple_membership(client):
    resource = client.post("/api/resources", json={"title": "Programmable data planes"}).json()
    networks = client.post("/api/collections", json={"name": "Networks"}).json()
    systems = client.post("/api/collections", json={"name": "Systems"}).json()
    child = client.post(
        "/api/collections",
        json={"name": "Load balancing", "parent_id": networks["id"]},
    ).json()
    tag = client.post("/api/tags", json={"name": "ASIC"}).json()
    project = client.post("/api/projects", json={"name": "Fabric study", "description": "Clos and beyond"}).json()

    added = client.post(
        "/api/collections/membership",
        json={"resource_id": resource["id"], "to_collection_id": networks["id"], "mode": "add"},
    )
    assert added.status_code == 204
    client.post(
        "/api/collections/membership",
        json={"resource_id": resource["id"], "to_collection_id": systems["id"], "mode": "add"},
    )
    moved = client.post(
        "/api/collections/membership",
        json={
            "resource_id": resource["id"],
            "from_collection_id": systems["id"],
            "to_collection_id": child["id"],
            "mode": "move",
        },
    )
    assert moved.status_code == 204
    client.patch(f"/api/resources/{resource['id']}", json={"tag_ids": [tag["id"]]})
    client.post(f"/api/projects/{project['id']}/resources/{resource['id']}")

    collections = {item["name"]: item for item in client.get("/api/collections").json()}
    assert resource["id"] in collections["Networks"]["resource_ids"]
    assert resource["id"] in collections["Load balancing"]["resource_ids"]
    assert resource["id"] not in collections["Systems"]["resource_ids"]
    detail = client.get(f"/api/resources/{resource['id']}").json()
    assert detail["tags"][0]["name"] == "ASIC"
    assert detail["projects"][0]["name"] == "Fabric study"

    reorder = client.post(
        "/api/collections/reorder",
        json={"parent_id": None, "ordered_ids": [systems["id"], networks["id"]]},
    )
    assert reorder.status_code == 204

    deleting = client.delete(f"/api/collections/{systems['id']}")
    assert deleting.status_code == 204
    still = client.get(f"/api/resources/{resource['id']}")
    assert still.status_code == 200


def test_external_file_open_stream_relink_and_reject_escape(client, papers, tmp_path):
    pdf = papers / "paper.pdf"
    _write_pdf(pdf, "RDMA in the Datacenter\nAda Lovelace\nAbstract\nA note on RDMA.\n")
    secret = tmp_path / "secret.txt"
    secret.write_text("nope")

    blocked = client.post("/api/metadata/path", json={"path": str(secret)})
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "path_not_allowed"

    created = client.post(
        "/api/resources",
        json={"title": "placeholder", "external_path": str(pdf)},
    )
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["title"] == "placeholder"
    attachment = body["attachments"][0]
    assert attachment["storage_mode"] == "external"
    assert attachment["available"] is True

    streamed = client.get(f"/api/attachments/{attachment['id']}/file")
    assert streamed.status_code == 200
    assert streamed.content.startswith(b"%PDF")

    pdf.unlink()
    missing = client.get(f"/api/resources/{body['id']}").json()["attachments"][0]
    assert missing["available"] is False
    moved = papers / "moved.pdf"
    _write_pdf(moved, "RDMA in the Datacenter\n")
    relinked = client.post(f"/api/attachments/{attachment['id']}/relink", json={"path": str(moved)})
    assert relinked.status_code == 200
    assert relinked.json()["available"] is True

    removed = client.delete(f"/api/attachments/{attachment['id']}")
    assert removed.status_code == 204
    assert moved.exists()


def test_managed_pdf_upload_is_indexed(client):
    payload = _pdf_bytes("All-to-All communication patterns\nAbstract\nThis discusses incast traffic.\n")
    preview = client.post(
        "/api/metadata/pdf",
        files={"file": ("alltoall.pdf", payload, "application/pdf")},
    )
    assert preview.status_code == 200, preview.text
    draft = preview.json()["draft"]
    assert "All-to-All" in draft["title"]
    token = preview.json()["attachment_token"]
    saved = client.post(
        "/api/resources",
        json={
            "title": draft["title"],
            "abstract": draft["abstract"],
            "authors": draft["authors"],
            "attachment_token": token,
            "field_origins": preview.json()["field_origins"],
            "metadata_source": "pdf",
        },
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["attachments"][0]["storage_mode"] == "managed"
    found = client.get("/api/search", params={"q": "incast"})
    assert found.json()["items"]


def test_backup_round_trip(client):
    client.post("/api/resources", json={"title": "Keep this paper"})
    created = client.post("/api/maintenance/backup")
    assert created.status_code == 200, created.text
    filename = created.json()["filename"]
    downloaded = client.get(f"/api/maintenance/backups/{filename}")
    assert downloaded.status_code == 200
    assert downloaded.content[:2] == b"PK"


def test_related_resources_use_shared_metadata_only(client):
    first = client.post(
        "/api/resources",
        json={"title": "Paper one about RDMA", "authors": ["Grace Hopper"], "keywords": ["RDMA"]},
    ).json()
    second = client.post(
        "/api/resources",
        json={"title": "Paper two", "authors": ["Grace Hopper"], "keywords": ["RDMA"]},
    ).json()
    client.post("/api/resources", json={"title": "Unrelated optics note"})
    related = client.get(f"/api/resources/{first['id']}/related")
    assert related.status_code == 200
    ids = [item["resource"]["id"] for item in related.json()]
    assert second["id"] in ids
    assert any("Grace Hopper" in reason for item in related.json() for reason in item["reasons"])


def _write_pdf(path, text: str) -> None:
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text((72, 72), text)
    document.save(path)
    document.close()


def _pdf_bytes(text: str) -> bytes:
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text((72, 72), text)
    payload = document.tobytes()
    document.close()
    return payload
