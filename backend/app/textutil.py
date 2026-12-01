from __future__ import annotations

import re
import unicodedata

DOI_RE = re.compile(r"\b10\.\d{4,9}/[-._;()/:A-Z0-9]+", re.IGNORECASE)
ARXIV_RE = re.compile(
    r"arxiv\.org/(?:abs|pdf|html)/(\d{4}\.\d{4,5})(?:v\d+)?",
    re.IGNORECASE,
)
ARXIV_OLD_RE = re.compile(
    r"arxiv\.org/(?:abs|pdf)/([a-z-]+/\d{7})(?:v\d+)?",
    re.IGNORECASE,
)
_DOI_PREFIX = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", re.IGNORECASE)


def normalize_text(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    stripped = "".join(char for char in decomposed if not unicodedata.combining(char))
    lowered = stripped.lower()
    cleaned = re.sub(r"[^a-z0-9]+", " ", lowered)
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_doi(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = _DOI_PREFIX.sub("", value.strip()).strip().rstrip(" .)")
    cleaned = cleaned.lower()
    return cleaned or None


def find_doi(text: str) -> str | None:
    match = DOI_RE.search(text or "")
    if not match:
        return None
    return normalize_doi(match.group(0).rstrip(".,;:)"))


def find_arxiv_id(value: str) -> str | None:
    match = ARXIV_RE.search(value) or ARXIV_OLD_RE.search(value)
    if not match:
        return None
    return match.group(1)


def fts_query(raw: str) -> str:
    tokens = re.findall(r"[\w]+", raw or "", flags=re.UNICODE)
    if not tokens:
        return ""
    return " AND ".join(f'"{token}"*' for token in tokens[:12])


def safe_filename(name: str) -> str:
    base = name.replace("\\", "/").split("/")[-1]
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return (cleaned or "file")[:180]
