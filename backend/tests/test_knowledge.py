def test_note_links_several_papers_and_is_searchable(client):
    first = client.post("/api/resources", json={"title": "Congestion control survey"}).json()
    second = client.post("/api/resources", json={"title": "Load balancing in clos"}).json()
    tag = client.post("/api/tags", json={"name": "Queueing"}).json()
    created = client.post(
        "/api/notes",
        json={
            "title": "Comparing the two fabrics",
            "body": "Both papers discuss incast and ECMP.",
            "note_type": "summary",
            "tag_ids": [tag["id"]],
            "links": [
                {"target_type": "resource", "target_id": first["id"]},
                {"target_type": "resource", "target_id": second["id"]},
            ],
        },
    )
    assert created.status_code == 200, created.text
    note = created.json()
    assert len(note["links"]) == 2
    assert {item["title"] for item in note["links"]} == {
        "Congestion control survey",
        "Load balancing in clos",
    }

    edited = client.patch(f"/api/notes/{note['id']}", json={"body": "Revised comparison of incast."})
    assert edited.status_code == 200
    assert "Revised comparison" in edited.json()["body"]

    found = client.get("/api/search", params={"q": "incast", "type": "note"})
    assert found.status_code == 200
    assert found.json()["items"][0]["entity_id"] == note["id"]

    for resource in (first, second):
        knowledge = client.get(f"/api/resources/{resource['id']}/knowledge").json()
        assert knowledge["notes"][0]["id"] == note["id"]

    pinned = client.patch(f"/api/notes/{note['id']}", json={"pinned": True, "archived": True})
    assert pinned.json()["pinned"] is True
    assert client.get("/api/search", params={"q": "incast", "type": "note"}).json()["items"] == []
    visible = client.get("/api/notes", params={"archived": False}).json()
    assert all(item["id"] != note["id"] for item in visible["items"])
    archived = client.get("/api/notes", params={"archived": True}).json()
    assert archived["items"][0]["id"] == note["id"]

    deleted = client.delete(f"/api/notes/{note['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/notes/{note['id']}").status_code == 404
    assert client.get(f"/api/resources/{first['id']}").status_code == 200


def test_dictionary_aliases_related_terms_and_papers(client):
    paper = client.post("/api/resources", json={"title": "Programmable switches"}).json()
    other = client.post(
        "/api/dictionary",
        json={"term": "Congestion control", "definition": "How senders react to load."},
    ).json()
    created = client.post(
        "/api/dictionary",
        json={
            "term": "ECMP",
            "definition": "Equal-cost multipath forwarding.",
            "explanation": "Hashes a flow onto one of several equal paths.",
            "examples": "A spine forwards by the five-tuple.",
            "category": "Forwarding",
            "familiarity": "learning",
            "aliases": [{"alias": "Equal-cost multipath", "kind": "alias"}, {"alias": "ECMP hashing", "kind": "abbreviation"}],
            "related_ids": [other["id"]],
            "resources": [{"resource_id": paper["id"], "relation_type": "introduces"}],
        },
    )
    assert created.status_code == 200, created.text
    entry = created.json()
    assert entry["familiarity"] == "learning"
    assert len(entry["aliases"]) == 2
    assert entry["related"][0]["term"] == "Congestion control"
    assert entry["resources"][0]["relation_type"] == "introduces"

    by_alias = client.get("/api/search", params={"q": "multipath", "type": "dictionary"})
    assert by_alias.json()["items"][0]["entity_id"] == entry["id"]
    by_letter = client.get("/api/dictionary", params={"letter": "e"}).json()
    assert by_letter["items"][0]["term"] == "ECMP"

    note = client.post(
        "/api/notes",
        json={
            "title": "Why ECMP collides",
            "body": "Large flows share a hash.",
            "links": [{"target_type": "dictionary_entry", "target_id": entry["id"]}],
        },
    ).json()
    again = client.get(f"/api/dictionary/{entry['id']}").json()
    assert again["notes"][0]["id"] == note["id"]
    assert client.get(f"/api/resources/{paper['id']}/knowledge").json()["concepts"][0]["term"] == "ECMP"

    mastered = client.patch(f"/api/dictionary/{entry['id']}", json={"familiarity": "mastered"})
    assert mastered.json()["familiarity"] == "mastered"

    duplicate = client.post("/api/dictionary", json={"term": "ecmp", "definition": "again"})
    assert duplicate.status_code == 409

    client.delete(f"/api/dictionary/{entry['id']}")
    assert client.get("/api/search", params={"q": "multipath", "type": "dictionary"}).json()["items"] == []
    surviving = client.get(f"/api/notes/{note['id']}").json()
    assert surviving["links"] == []


def test_note_backlink_and_project_link(client):
    project = client.post("/api/projects", json={"name": "Fabric study"}).json()
    source = client.post("/api/notes", json={"title": "Open questions", "note_type": "question"}).json()
    linked = client.post(
        "/api/notes",
        json={
            "title": "Follow-up",
            "links": [
                {"target_type": "note", "target_id": source["id"]},
                {"target_type": "project", "target_id": project["id"]},
            ],
        },
    ).json()
    detail = client.get(f"/api/notes/{source['id']}").json()
    assert detail["backlinks"][0]["id"] == linked["id"]
    client.delete(f"/api/projects/{project['id']}")
    remaining = client.get(f"/api/notes/{linked['id']}").json()
    assert [item["target_type"] for item in remaining["links"]] == ["note"]
