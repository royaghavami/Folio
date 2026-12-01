import socket

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def papers(tmp_path):
    folder = tmp_path / "papers"
    folder.mkdir()
    return folder


@pytest.fixture
def settings(tmp_path, papers):
    return Settings(
        data_dir=tmp_path / "data",
        library_roots=str(papers),
        metadata_timeout_seconds=2,
    )


@pytest.fixture
def client(settings):
    application = create_app(settings)
    with TestClient(application) as test_client:
        yield test_client


def public_resolve(host, *_args, **_kwargs):
    if host.endswith(".blocked"):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.1.2.3", 0))]
    return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]


def crossref_message():
    return {
        "status": "ok",
        "message": {
            "type": "journal-article",
            "title": ["Congestion Control for Datacenter Networks"],
            "author": [{"given": "Ada", "family": "Lovelace"}, {"given": "Alan", "family": "Turing"}],
            "issued": {"date-parts": [[2019]]},
            "abstract": "<jats:p>A study of incast and ECMP.</jats:p>",
            "container-title": ["SIGCOMM"],
            "publisher": "ACM",
            "DOI": "10.1000/folio.1",
            "URL": "https://doi.org/10.1000/folio.1",
            "subject": ["ECMP", "incast"],
        },
    }


@pytest.fixture
def metadata_client(settings):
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
            <title>Ignored</title>
            <meta name="citation_title" content="Switch ASIC Pipelines">
            <meta name="citation_author" content="Grace Hopper">
            <meta name="citation_doi" content="10.1000/folio.1">
            <meta name="citation_publication_date" content="2020">
            <meta name="citation_journal_title" content="NSDI">
            </head></html>
            """
            return httpx.Response(200, text=html)
        if "empty.example" in url:
            return httpx.Response(200, text="<html><head><title></title></head></html>")
        return httpx.Response(404, text="no")

    application = create_app(settings)
    with TestClient(application) as test_client:
        test_client.app.state.session_factory  # lifespan started
        yield test_client, handler
