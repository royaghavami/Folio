from fastapi.testclient import TestClient

from app.main import create_app
from app.services.files import contained_file


def test_deleting_a_used_tag_keeps_the_resource_and_drops_the_term(client):
    resource = client.post("/api/resources", json={"title": "A plain title"}).json()
    tag = client.post("/api/tags", json={"name": "Zeppelin"}).json()
    attached = client.patch(f"/api/resources/{resource['id']}", json={"tag_ids": [tag["id"]]})
    assert attached.status_code == 200
    assert client.get("/api/search", params={"q": "zeppelin"}).json()["items"]

    deleted = client.delete(f"/api/tags/{tag['id']}")
    assert deleted.status_code == 204, deleted.text
    assert client.get(f"/api/resources/{resource['id']}").status_code == 200
    assert client.get("/api/search", params={"q": "zeppelin"}).json()["items"] == []
    assert client.get("/api/tags").json() == []


def test_collection_rename_and_delete_update_search(client):
    resource = client.post("/api/resources", json={"title": "A second plain title"}).json()
    parent = client.post("/api/collections", json={"name": "Quasar"}).json()
    child = client.post("/api/collections", json={"name": "Orbit", "parent_id": parent["id"]}).json()
    client.post(
        "/api/collections/membership",
        json={"resource_id": resource["id"], "to_collection_id": child["id"], "mode": "add"},
    )
    renamed = client.patch(f"/api/collections/{child['id']}", json={"name": "Perigee"})
    assert renamed.status_code == 200
    assert client.get("/api/search", params={"q": "perigee"}).json()["items"]
    assert client.get("/api/search", params={"q": "orbit"}).json()["items"] == []

    deleted = client.delete(f"/api/collections/{parent['id']}")
    assert deleted.status_code == 204, deleted.text
    assert client.get(f"/api/resources/{resource['id']}").status_code == 200
    assert client.get("/api/search", params={"q": "perigee"}).json()["items"] == []


def test_project_rename_updates_search(client):
    resource = client.post("/api/resources", json={"title": "A third plain title"}).json()
    project = client.post("/api/projects", json={"name": "Kallisto"}).json()
    client.post(f"/api/projects/{project['id']}/resources/{resource['id']}")
    renamed = client.patch(f"/api/projects/{project['id']}", json={"name": "Callisto"})
    assert renamed.status_code == 200
    assert client.get("/api/search", params={"q": "callisto"}).json()["items"]
    deleted = client.delete(f"/api/projects/{project['id']}")
    assert deleted.status_code == 204
    assert client.get("/api/search", params={"q": "callisto"}).json()["items"] == []


def test_import_token_cannot_escape_the_incoming_folder(client):
    created = client.post(
        "/api/resources",
        json={"title": "Should not attach", "attachment_token": "../outside"},
    )
    assert created.status_code == 404
    assert created.json()["error"]["code"] == "token_expired"
    assert client.get("/api/resources").json()["total"] == 0


def test_oversized_upload_stops_at_the_limit(settings):
    settings.max_upload_bytes = 16
    with TestClient(create_app(settings)) as client:
        resource = client.post("/api/resources", json={"title": "Short file"}).json()
        response = client.post(
            f"/api/resources/{resource['id']}/attachments",
            files={"file": ("note.pdf", b"%PDF-1.4 " + b"x" * 40, "application/pdf")},
        )
        assert response.status_code == 413
        assert response.json()["error"]["code"] == "file_too_large"


def test_static_files_cannot_leave_the_build_directory(tmp_path):
    root = tmp_path / "dist"
    nested = root / "assets"
    nested.mkdir(parents=True)
    (nested / "app.js").write_text("ok")
    secret = tmp_path / "secret.txt"
    secret.write_text("nope")
    assert contained_file(root, "assets/app.js") == nested / "app.js"
    assert contained_file(root, "../secret.txt") is None
    assert contained_file(root, "assets/../../secret.txt") is None
