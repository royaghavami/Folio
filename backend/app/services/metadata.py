from __future__ import annotations

import ipaddress
import logging
import socket
import uuid
import xml.etree.ElementTree as ET
from collections.abc import Callable
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

from app.config import Settings
from app.errors import AppError
from app.schemas import Draft, MetadataPreview
from app.services.duplicates import find_duplicates
from app.services.files import save_incoming, sha256_bytes
from app.services.pdf_extract import extract_pdf
from app.textutil import find_arxiv_id, find_doi, normalize_doi
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

CROSSREF_TYPES = {
    "journal-article": "journal_article",
    "proceedings-article": "conference_paper",
    "book": "book",
    "book-chapter": "book_chapter",
    "report": "technical_report",
    "posted-content": "paper",
    "dissertation": "technical_report",
}

FIELD_LABELS = {
    "type": "Type",
    "title": "Title",
    "year": "Year",
    "abstract": "Abstract",
    "doi": "DOI",
    "url": "URL",
    "publisher": "Publisher",
    "venue": "Venue",
    "authors": "Authors",
    "keywords": "Keywords",
}

Resolver = Callable[..., list]


class _MetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.meta: dict[str, list[str]] = {}
        self.title_parts: list[str] = []
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "title":
            self._in_title = True
            return
        if tag.lower() != "meta":
            return
        data = {key.lower(): (value or "") for key, value in attrs}
        name = (data.get("name") or data.get("property") or data.get("itemprop") or "").lower()
        content = data.get("content") or ""
        if name and content:
            self.meta.setdefault(name, []).append(content.strip())

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)


class MetadataService:
    def __init__(
        self,
        session: Session,
        settings: Settings,
        *,
        transport: httpx.BaseTransport | None = None,
        resolve: Resolver | None = None,
    ) -> None:
        self.session = session
        self.settings = settings
        self._transport = transport
        self._resolve = resolve or socket.getaddrinfo

    def lookup(self, *, doi: str | None, url: str | None) -> MetadataPreview:
        warnings: list[str] = []
        if doi and doi.strip():
            draft, origins, providers = self._from_doi(normalize_doi(doi) or doi.strip(), warnings)
            if not draft.title:
                warnings.append("No title came back. You can type one before saving.")
            return self._preview(draft, origins, providers, warnings)
        if url and url.strip():
            return self._lookup_url(url.strip(), warnings)
        raise AppError("Provide a DOI or a URL.", status_code=400, code="missing_identifier")

    def inspect_pdf_bytes(self, filename: str, payload: bytes) -> MetadataPreview:
        self._check_size(len(payload))
        if not payload.startswith(b"%PDF"):
            raise AppError("That file is not a PDF.", status_code=400, code="not_pdf")
        token = str(uuid.uuid4())
        path = save_incoming(self.settings, token, filename or "document.pdf", payload)
        extracted = extract_pdf(path)
        return self._preview_from_extraction(
            extracted,
            token=token,
            sha=sha256_bytes(payload),
            filename=filename,
        )

    def inspect_path(self, path_str: str) -> MetadataPreview:
        from app.services.files import resolve_allowed_file, sha256_file

        resolved = resolve_allowed_file(self.settings, path_str)
        digest = sha256_file(resolved)
        if resolved.suffix.lower() == ".pdf":
            extracted = extract_pdf(resolved)
            preview = self._preview_from_extraction(
                extracted,
                token=None,
                sha=digest,
                filename=resolved.name,
            )
            preview.external_path = str(resolved)
            preview.sha256 = digest
            return preview
        draft = Draft(title=resolved.stem.replace("_", " "), type="other")
        origins = {"title": "filename"}
        preview = self._preview(draft, origins, ["filename"], ["Only PDF text is extracted automatically."])
        preview.external_path = str(resolved)
        preview.sha256 = digest
        return preview

    def fetch_for_resource(self, doi: str | None, url: str | None) -> tuple[Draft, dict[str, str], list[str], list[str]]:
        warnings: list[str] = []
        if doi:
            return (*self._from_doi(normalize_doi(doi) or doi, warnings), warnings)
        if url:
            preview = self._lookup_url(url, warnings)
            return preview.draft, preview.field_origins, preview.providers, preview.warnings
        raise AppError("Add a DOI or URL before refreshing metadata.", status_code=400, code="missing_identifier")

    def _preview_from_extraction(
        self,
        extracted: dict[str, object],
        *,
        token: str | None,
        sha: str,
        filename: str,
    ) -> MetadataPreview:
        warnings: list[str] = []
        draft = Draft(
            title=str(extracted.get("title") or ""),
            authors=list(extracted.get("authors") or []),
            abstract=str(extracted.get("abstract") or "") or None,
            doi=str(extracted.get("doi") or "") or None,
            type="paper",
        )
        origins = {field: "pdf" for field in ("title", "authors", "abstract", "doi") if getattr(draft, field)}
        providers = ["pdf"]
        if draft.doi:
            try:
                enriched, enriched_origins, enriched_providers = self._from_doi(draft.doi, warnings)
                draft, origins = _fill_gaps(draft, origins, enriched, enriched_origins)
                providers.extend(enriched_providers)
            except AppError as exc:
                warnings.append(exc.message)
        elif draft.title:
            warnings.append("No DOI was found in the PDF. The title and abstract are guesses from the file.")
        if not draft.title:
            draft.title = filename
            origins["title"] = "filename"
            warnings.append("No title was found in the PDF.")
        preview = self._preview(draft, origins, providers, warnings, sha256=sha)
        preview.attachment_token = token
        return preview

    def _preview(
        self,
        draft: Draft,
        origins: dict[str, str],
        providers: list[str],
        warnings: list[str],
        sha256: str | None = None,
    ) -> MetadataPreview:
        duplicates = find_duplicates(
            self.session,
            doi=draft.doi,
            title=draft.title,
            year=draft.year,
            sha256=sha256,
        )
        return MetadataPreview(
            draft=draft,
            field_origins=origins,
            providers=_unique(providers),
            warnings=warnings,
            duplicates=duplicates,
            sha256=sha256,
        )

    def _from_doi(self, doi: str, warnings: list[str]) -> tuple[Draft, dict[str, str], list[str]]:
        normalized = normalize_doi(doi) or doi
        draft = Draft(doi=normalized)
        origins: dict[str, str] = {}
        providers: list[str] = []
        crossref = self._get_json(f"https://api.crossref.org/works/{normalized}")
        if crossref and crossref.get("message"):
            mapped, mapped_origins = _from_crossref(crossref["message"])
            draft, origins = _fill_gaps(draft, origins, mapped, mapped_origins)
            providers.append("crossref")
        else:
            warnings.append("Crossref had no record for that DOI.")
        if not draft.title or not draft.authors or not draft.abstract:
            openalex = self._get_json(f"https://api.openalex.org/works/https://doi.org/{normalized}")
            if openalex and openalex.get("id"):
                mapped, mapped_origins = _from_openalex(openalex)
                draft, origins = _fill_gaps(draft, origins, mapped, mapped_origins)
                providers.append("openalex")
        if not draft.title:
            raise AppError(
                "No metadata provider returned a title. You can still enter the reference by hand.",
                status_code=404,
                code="metadata_not_found",
            )
        origins.setdefault("doi", providers[0] if providers else "manual")
        return draft, origins, providers

    def _lookup_url(self, url: str, warnings: list[str]) -> MetadataPreview:
        doi = find_doi(url)
        if doi:
            draft, origins, providers = self._from_doi(doi, warnings)
            if not draft.url:
                draft.url = url
                origins["url"] = "url"
            return self._preview(draft, origins, providers, warnings)
        arxiv_id = find_arxiv_id(url)
        if arxiv_id:
            draft, origins, providers = self._from_arxiv(arxiv_id, warnings)
            return self._preview(draft, origins, providers, warnings)
        response = self._fetch_public(url)
        content_type = response.headers.get("content-type", "")
        if "pdf" in content_type or url.lower().split("?", 1)[0].endswith(".pdf"):
            payload = response.content
            self._check_size(len(payload))
            if not payload.startswith(b"%PDF"):
                raise AppError("The URL did not return a PDF.", status_code=400, code="not_pdf")
            token = str(uuid.uuid4())
            path = save_incoming(self.settings, token, "download.pdf", payload)
            extracted = extract_pdf(path)
            preview = self._preview_from_extraction(
                extracted, token=token, sha=sha256_bytes(payload), filename="download.pdf"
            )
            if not preview.draft.url:
                preview.draft.url = url
                preview.field_origins["url"] = "url"
            preview.warnings = _unique(warnings + preview.warnings)
            return preview
        html = response.text[:1_000_000]
        draft, origins = _from_html(url, html)
        providers = ["html"]
        if draft.doi:
            try:
                enriched, enriched_origins, enriched_providers = self._from_doi(draft.doi, warnings)
                draft, origins = _fill_gaps(draft, origins, enriched, enriched_origins)
                providers.extend(enriched_providers)
            except AppError as exc:
                warnings.append(exc.message)
        if not draft.title:
            raise AppError(
                "That page did not expose a title or citation metadata. Enter the reference by hand.",
                status_code=404,
                code="metadata_not_found",
            )
        return self._preview(draft, origins, providers, warnings)

    def _from_arxiv(self, arxiv_id: str, warnings: list[str]) -> tuple[Draft, dict[str, str], list[str]]:
        response = self._fetch_public(f"https://export.arxiv.org/api/query?id_list={arxiv_id}")
        draft, origins = _from_arxiv_xml(response.text)
        providers = ["arxiv"]
        if not draft.title:
            raise AppError("arXiv did not return that record.", status_code=404, code="metadata_not_found")
        if draft.title:
            query = draft.title.replace(" ", "+")
            openalex = self._get_json(f"https://api.openalex.org/works?search={query}&per-page=1")
            results = (openalex or {}).get("results") or []
            if results:
                mapped, mapped_origins = _from_openalex(results[0])
                if _titles_close(draft.title, mapped.title):
                    draft, origins = _fill_gaps(draft, origins, mapped, mapped_origins)
                    providers.append("openalex")
                else:
                    warnings.append("OpenAlex returned a different title, so it was ignored.")
        return draft, origins, providers

    def _client(self) -> httpx.Client:
        return httpx.Client(
            transport=self._transport,
            timeout=self.settings.metadata_timeout_seconds,
            follow_redirects=False,
            headers={"User-Agent": f"Folio/0.1 (mailto:{self.settings.mailto})"},
        )

    def _get_json(self, url: str) -> dict[str, Any] | None:
        try:
            with self._client() as client:
                response = client.get(url)
        except httpx.HTTPError as exc:
            logger.warning("metadata request failed: %s", exc)
            return None
        if response.status_code >= 400:
            return None
        try:
            data = response.json()
        except ValueError:
            return None
        return data if isinstance(data, dict) else None

    def _fetch_public(self, url: str) -> httpx.Response:
        current = url
        with self._client() as client:
            for _ in range(4):
                _assert_public_url(current, self._resolve)
                try:
                    response = client.get(current)
                except httpx.HTTPError as exc:
                    raise AppError(
                        "The address could not be fetched. You can still enter the reference by hand.",
                        status_code=502,
                        code="fetch_failed",
                    ) from exc
                if response.status_code in {301, 302, 303, 307, 308}:
                    location = response.headers.get("location")
                    if not location:
                        break
                    current = urljoin(current, location)
                    continue
                if response.status_code >= 400:
                    raise AppError(
                        f"The address returned HTTP {response.status_code}.",
                        status_code=502,
                        code="fetch_failed",
                    )
                return response
        raise AppError("Too many redirects.", status_code=502, code="fetch_failed")

    def _check_size(self, size: int) -> None:
        if size > self.settings.max_upload_bytes:
            raise AppError("That file is larger than the 80 MB limit.", status_code=413, code="file_too_large")


def _assert_public_url(url: str, resolve: Resolver) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise AppError("Only public http(s) addresses can be fetched.", status_code=400, code="bad_url")
    host = parsed.hostname
    try:
        literal = ipaddress.ip_address(host)
        addresses = [literal]
    except ValueError:
        try:
            infos = resolve(host, None)
        except socket.gaierror as exc:
            raise AppError("That host could not be resolved.", status_code=400, code="bad_url") from exc
        addresses = []
        for info in infos:
            try:
                addresses.append(ipaddress.ip_address(info[4][0]))
            except ValueError:
                continue
    if not addresses:
        raise AppError("That host could not be resolved.", status_code=400, code="bad_url")
    for ip in addresses:
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            raise AppError(
                "Folio will not fetch addresses on a private network.",
                status_code=400,
                code="url_blocked",
            )


def _from_crossref(message: dict[str, Any]) -> tuple[Draft, dict[str, str]]:
    title = " ".join((message.get("title") or [""])[0].split())
    authors = []
    for person in message.get("author") or []:
        name = " ".join(
            part for part in (person.get("given") or "", person.get("family") or person.get("name") or "") if part
        ).strip()
        if name:
            authors.append(name)
    year = None
    issued = ((message.get("issued") or {}).get("date-parts") or [[]])[0]
    if issued and isinstance(issued[0], int):
        year = issued[0]
    abstract = _strip_tags(message.get("abstract") or "")
    venue = " ".join(((message.get("container-title") or [""])[0] or "").split())
    draft = Draft(
        type=CROSSREF_TYPES.get(message.get("type") or "", "paper"),  # type: ignore[arg-type]
        title=title,
        year=year,
        abstract=abstract or None,
        doi=normalize_doi(message.get("DOI")),
        url=message.get("URL"),
        publisher=(message.get("publisher") or None),
        venue=venue or None,
        authors=authors,
        keywords=[item for item in (message.get("subject") or []) if isinstance(item, str)],
    )
    origins = {field: "crossref" for field in FIELD_LABELS if _present(draft, field)}
    return draft, origins


def _from_openalex(work: dict[str, Any]) -> tuple[Draft, dict[str, str]]:
    authors = []
    for authorship in work.get("authorships") or []:
        name = ((authorship.get("author") or {}).get("display_name") or "").strip()
        if name:
            authors.append(name)
    location = work.get("primary_location") or {}
    source = (location.get("source") or {}).get("display_name")
    abstract = _reconstruct_abstract(work.get("abstract_inverted_index") or {})
    keywords = []
    for item in work.get("keywords") or []:
        if isinstance(item, dict) and item.get("display_name"):
            keywords.append(item["display_name"])
        elif isinstance(item, str):
            keywords.append(item)
    type_map = {
        "article": "journal_article",
        "book": "book",
        "book-chapter": "book_chapter",
        "dissertation": "technical_report",
        "preprint": "paper",
        "report": "technical_report",
    }
    draft = Draft(
        type=type_map.get(work.get("type") or "", "paper"),  # type: ignore[arg-type]
        title=(work.get("display_name") or work.get("title") or "").strip(),
        year=work.get("publication_year"),
        abstract=abstract or None,
        doi=normalize_doi(work.get("doi")),
        url=(location.get("landing_page_url") or work.get("id")),
        venue=source,
        publisher=((location.get("source") or {}).get("host_organization_name")),
        authors=authors,
        keywords=keywords,
    )
    origins = {field: "openalex" for field in FIELD_LABELS if _present(draft, field)}
    return draft, origins


def _from_arxiv_xml(xml_text: str) -> tuple[Draft, dict[str, str]]:
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return Draft(), {}
    ns = {"a": "http://www.w3.org/2005/Atom"}
    entry = root.find("a:entry", ns)
    if entry is None:
        return Draft(), {}
    title = " ".join((entry.findtext("a:title", default="") or "").split())
    summary = " ".join((entry.findtext("a:summary", default="") or "").split())
    authors = [
        (node.findtext("a:name", default="") or "").strip()
        for node in entry.findall("a:author", ns)
    ]
    published = entry.findtext("a:published", default="") or ""
    year = int(published[:4]) if len(published) >= 4 and published[:4].isdigit() else None
    arxiv_url = entry.findtext("a:id", default="") or None
    doi = None
    for link in entry.findall("a:link", ns):
        href = link.attrib.get("href") or ""
        if "doi.org" in href:
            doi = normalize_doi(href)
    draft = Draft(
        type="paper",
        title=title,
        year=year,
        abstract=summary or None,
        doi=doi,
        url=arxiv_url,
        authors=[author for author in authors if author],
        venue="arXiv",
    )
    origins = {field: "arxiv" for field in FIELD_LABELS if _present(draft, field)}
    return draft, origins


def _from_html(url: str, html: str) -> tuple[Draft, dict[str, str]]:
    parser = _MetaParser()
    parser.feed(html)
    meta = parser.meta

    def first(*keys: str) -> str:
        for key in keys:
            values = meta.get(key)
            if values and values[0].strip():
                return values[0].strip()
        return ""

    authors = meta.get("citation_author") or meta.get("author") or []
    doi = normalize_doi(first("citation_doi", "doi"))
    year_raw = first("citation_publication_date", "citation_date", "citation_year")
    year = int(year_raw[:4]) if len(year_raw) >= 4 and year_raw[:4].isdigit() else None
    keywords_raw = first("citation_keywords", "keywords")
    keywords = [part.strip() for part in keywords_raw.split(",") if part.strip()] if keywords_raw else []
    title = first("citation_title", "og:title", "dc.title") or " ".join("".join(parser.title_parts).split())
    draft = Draft(
        type="website" if not doi else "journal_article",
        title=title,
        year=year,
        abstract=first("citation_abstract", "description", "og:description") or None,
        doi=doi,
        url=first("citation_public_url", "og:url") or url,
        publisher=first("citation_publisher", "publisher") or None,
        venue=first("citation_journal_title", "citation_conference_title") or None,
        authors=[author for author in authors if author],
        keywords=keywords,
    )
    origins = {field: "html" for field in FIELD_LABELS if _present(draft, field)}
    return draft, origins


def _reconstruct_abstract(inverted: dict[str, list[int]]) -> str:
    pairs: list[tuple[int, str]] = []
    for word, positions in inverted.items():
        for position in positions:
            pairs.append((position, word))
    pairs.sort()
    return " ".join(word for _, word in pairs)


def _strip_tags(value: str) -> str:
    import re

    return " ".join(re.sub(r"<[^>]+>", " ", value).split())


def _present(draft: Draft, field: str) -> bool:
    value = getattr(draft, field)
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, list):
        return len(value) > 0
    return True


def _fill_gaps(
    base: Draft,
    base_origins: dict[str, str],
    extra: Draft,
    extra_origins: dict[str, str],
) -> tuple[Draft, dict[str, str]]:
    data = base.model_dump()
    origins = dict(base_origins)
    for field in FIELD_LABELS:
        current = data.get(field)
        incoming = getattr(extra, field)
        empty = current in (None, "", []) or current == "paper" and field == "type" and extra_origins.get("type")
        if field == "type":
            if origins.get("type") in {None, "pdf", "filename"} and extra_origins.get("type"):
                data["type"] = incoming
                origins["type"] = extra_origins["type"]
            continue
        if empty and incoming not in (None, "", []):
            data[field] = incoming
            if field in extra_origins:
                origins[field] = extra_origins[field]
    return Draft.model_validate(data), origins


def _titles_close(left: str, right: str) -> bool:
    from app.textutil import normalize_text

    a = normalize_text(left)
    b = normalize_text(right)
    if not a or not b:
        return False
    return a == b or a in b or b in a


def _unique(items: list[str]) -> list[str]:
    seen: list[str] = []
    for item in items:
        if item not in seen:
            seen.append(item)
    return seen
