from app.services.graph import paper_visual


def test_paper_visual_distinguishes_missing_counts_and_dates():
    unknown_size, unknown_opacity, known_count, known_year = paper_visual(None, None, 2026)
    zero_size, _, zero_known, _ = paper_visual(2026, 0, 2026)
    cited_size, recent_opacity, _, recent_year = paper_visual(2026, 500, 2026)
    _, old_opacity, _, old_year = paper_visual(1990, 500, 2026)
    assert known_count is False and known_year is False
    assert zero_known is True
    assert unknown_size != zero_size
    assert cited_size > zero_size
    assert recent_year is True and old_year is True
    assert recent_opacity > old_opacity
    assert recent_opacity > unknown_opacity


def test_graph_round_trip_direction_and_duplicates(client):
    older = client.post("/api/resources", json={"title": "Early fabric", "year": 2001}).json()
    newer = client.post("/api/resources", json={"title": "Recent fabric", "year": 2024, "citation_count": 120}).json()
    client.patch(f"/api/resources/{older['id']}", json={"citation_count": 0})
    note = client.post("/api/notes", json={"title": "Comparison", "body": "The newer paper cites the older one."}).json()
    term = client.post("/api/dictionary", json={"term": "ECMP", "definition": "Equal-cost multipath."}).json()
    other = client.post("/api/dictionary", json={"term": "Hashing", "definition": "Picking a path."}).json()
    project = client.post("/api/projects", json={"name": "Fabric study"}).json()

    cites = client.post(
        "/api/graph/edges",
        json={
            "source_type": "resource",
            "source_id": newer["id"],
            "target_type": "resource",
            "target_id": older["id"],
            "relation_type": "cites",
            "description": "Section 2",
            "reference": "DOI comparison",
        },
    )
    assert cites.status_code == 200, cites.text
    edge = cites.json()
    assert edge["directed"] is True
    assert edge["source"].endswith(newer["id"])
    assert edge["target"].endswith(older["id"])
    again = client.post(
        "/api/graph/edges",
        json={
            "source_type": "resource",
            "source_id": newer["id"],
            "target_type": "resource",
            "target_id": older["id"],
            "relation_type": "cites",
        },
    )
    assert again.status_code == 409

    edited = client.patch(f"/api/graph/edges/{edge['id']}", json={"description": "Section 2.1"})
    assert edited.status_code == 200
    assert edited.json()["description"] == "Section 2.1"
    assert edited.json()["reference"] == "DOI comparison"

    note_edge = client.post(
        "/api/graph/edges",
        json={
            "source_type": "note",
            "source_id": note["id"],
            "target_type": "resource",
            "target_id": newer["id"],
            "relation_type": "references",
        },
    )
    assert note_edge.status_code == 200, note_edge.text
    explains = client.post(
        "/api/graph/edges",
        json={
            "source_type": "note",
            "source_id": note["id"],
            "target_type": "dictionary_entry",
            "target_id": term["id"],
            "relation_type": "explains",
        },
    )
    assert explains.status_code == 200
    related = client.post(
        "/api/graph/edges",
        json={
            "source_type": "dictionary_entry",
            "source_id": term["id"],
            "target_type": "dictionary_entry",
            "target_id": other["id"],
            "relation_type": "related",
        },
    )
    assert related.status_code == 200
    contains = client.post(
        "/api/graph/edges",
        json={
            "source_type": "project",
            "source_id": project["id"],
            "target_type": "resource",
            "target_id": newer["id"],
            "relation_type": "contains",
        },
    )
    assert contains.status_code == 200
    project_note = client.post(
        "/api/graph/edges",
        json={
            "source_type": "project",
            "source_id": project["id"],
            "target_type": "note",
            "target_id": note["id"],
            "relation_type": "contains",
        },
    )
    assert project_note.status_code == 200

    graph = client.get("/api/graph", params={"focus_type": "note", "focus_id": note["id"], "depth": 1}).json()
    titles = {item["title"] for item in graph["nodes"]}
    assert "Comparison" in titles
    assert "Recent fabric" in titles
    assert "ECMP" in titles
    assert "Early fabric" not in titles
    wider = client.get("/api/graph", params={"focus_type": "note", "focus_id": note["id"], "depth": 2}).json()
    assert "Early fabric" in {item["title"] for item in wider["nodes"]}

    visual = {item["title"]: item for item in client.get("/api/graph").json()["nodes"]}
    assert visual["Recent fabric"]["citation_known"] is True
    assert visual["Recent fabric"]["size"] > visual["Early fabric"]["size"]
    assert visual["Recent fabric"]["opacity"] > visual["Early fabric"]["opacity"]
    assert visual["Comparison"]["shape"] == "rounded"
    assert visual["ECMP"]["shape"] == "diamond"

    removed = client.delete(f"/api/graph/edges/{edge['id']}")
    assert removed.status_code == 204
    leftover = client.get("/api/graph", params={"relation_types": "cites"}).json()
    assert leftover["edges"] == []

    client.delete(f"/api/resources/{newer['id']}")
    after = client.get("/api/graph", params={"focus_type": "note", "focus_id": note["id"], "depth": 1}).json()
    assert all(item["entity_id"] != newer["id"] for item in after["nodes"])
    assert all(newer["id"] not in item["target"] for item in after["edges"])
