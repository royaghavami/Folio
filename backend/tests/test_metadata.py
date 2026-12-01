import httpx
import pytest

from app.api.routes import metadata as metadata_dependency
from app.services.metadata import MetadataService
from app.textutil import fts_query, normalize_doi, normalize_text
from tests.conftest import crossref_message, public_resolve


@pytest.fixture
def meta_client(client):
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "api.crossref.org" in url and "10.1000/folio.1" in url:
            return httpx.Response(200, json=crossref_message())
        if "api.crossref.org" in url:
            return httpx.Response(404, json={"message": "missing"})
        if "api.openalex.org" in url:
            return httpx.Response(404, json={"error": "missing"})
        if "citation.example" in url:
            html = """
            <html><head>
            <meta name="citation_title" content="Switch ASIC Pipelines">
            <meta name="citation_author" content="Grace Hopper">
            <meta name="citation_doi" content="10.2000/not-in-crossref">
            <meta name="citation_journal_title" content="NSDI">
            </head></html>
            """
            return httpx.Response(200, text=html)
        if "empty.example" in url:
            return httpx.Response(200, text="<html><head></head><body>no title here</body></html>")
        return httpx.Response(404, text="no")

    def override():
        session = client.app.state.session_factory()
        try:
            yield MetadataService(
                session,
                client.app.state.settings,
                transport=httpx.MockTransport(handler),
                resolve=public_resolve,
            )
        finally:
            session.close()

    client.app.dependency_overrides[metadata_dependency] = override
    yield client
    client.app.dependency_overrides.clear()


def test_doi_lookup_maps_crossref_and_does_not_save(meta_client):
    response = meta_client.post("/api/metadata/lookup", json={"doi": "https://doi.org/10.1000/folio.1"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["draft"]["title"] == "Congestion Control for Datacenter Networks"
    assert body["draft"]["authors"] == ["Ada Lovelace", "Alan Turing"]
    assert body["draft"]["year"] == 2019
    assert body["draft"]["type"] == "journal_article"
    assert "ECMP" in body["draft"]["abstract"]
    assert body["field_origins"]["title"] == "crossref"
    assert body["providers"] == ["crossref"]
    assert meta_client.get("/api/resources").json()["total"] == 0


def test_user_can_save_lookup_and_manual_fields_are_locked(meta_client):
    preview = meta_client.post("/api/metadata/lookup", json={"doi": "10.1000/folio.1"}).json()
    draft = preview["draft"]
    draft["title"] = "My corrected title"
    origins = dict(preview["field_origins"])
    origins["title"] = "manual"
    saved = meta_client.post(
        "/api/resources",
        json={
            **draft,
            "field_origins": origins,
            "metadata_source": "crossref",
        },
    )
    assert saved.status_code == 200, saved.text
    resource_id = saved.json()["id"]
    assert saved.json()["field_origins"]["title"] == "manual"
    assert saved.json()["field_origins"]["abstract"] == "crossref"

    refresh = meta_client.post(f"/api/resources/{resource_id}/metadata/preview")
    assert refresh.status_code == 200, refresh.text
    title_diff = next(item for item in refresh.json()["diffs"] if item["field"] == "title")
    assert title_diff["locked"] is True

    applied = meta_client.post(
        f"/api/resources/{resource_id}/metadata/apply",
        json={
            "fields": ["title", "venue"],
            "draft": preview["draft"],
            "field_origins": preview["field_origins"],
        },
    )
    assert applied.status_code == 200, applied.text
    body = applied.json()
    assert body["title"] == "My corrected title"
    assert body["venue"] == "SIGCOMM"


def test_html_lookup_and_private_url_blocked(meta_client):
    page = meta_client.post("/api/metadata/lookup", json={"url": "https://citation.example/paper"})
    assert page.status_code == 200, page.text
    assert page.json()["draft"]["title"] == "Switch ASIC Pipelines"
    assert "html" in page.json()["providers"]

    blocked = meta_client.post("/api/metadata/lookup", json={"url": "http://10.1.2.3/latest"})
    assert blocked.status_code == 400
    assert blocked.json()["error"]["code"] == "url_blocked"

    named = meta_client.post("/api/metadata/lookup", json={"url": "http://printer.blocked/admin"})
    assert named.status_code == 400
    assert named.json()["error"]["code"] == "url_blocked"


def test_duplicate_doi_is_reported_but_not_forced(meta_client):
    preview = meta_client.post("/api/metadata/lookup", json={"doi": "10.1000/folio.1"}).json()
    meta_client.post("/api/resources", json={**preview["draft"], "field_origins": preview["field_origins"]})
    again = meta_client.post("/api/metadata/lookup", json={"doi": "10.1000/folio.1"})
    assert again.json()["duplicates"][0]["reason"] == "Same DOI"
    saved = meta_client.post("/api/resources", json=preview["draft"])
    assert saved.status_code == 200
    assert meta_client.get("/api/resources").json()["total"] == 2


def test_text_helpers():
    assert normalize_doi("https://doi.org/10.1000/ABC") == "10.1000/abc"
    assert normalize_text("ÉCMP — Load") == "ecmp load"
    assert fts_query('ecmp "quotes"') == '"ecmp"* AND "quotes"*'
    assert public_resolve("example.com")[0][4][0] == "93.184.216.34"
