from __future__ import annotations

import re
from pathlib import Path

import pymupdf

from app.textutil import find_doi

MAX_STORED_TEXT = 500_000


def extract_pdf(path: Path) -> dict[str, object]:
    document = pymupdf.open(path)
    try:
        meta = document.metadata or {}
        pages: list[str] = []
        for index, page in enumerate(document):
            pages.append(page.get_text("text") or "")
            if index >= 12 and sum(len(part) for part in pages) > 30_000:
                break
            if index >= 40:
                break
        text = "\n".join(pages)
    finally:
        document.close()

    title = _clean_meta(str(meta.get("title") or ""))
    if not title:
        title = _guess_title(text)
    authors = _split_authors(str(meta.get("author") or ""))
    abstract = _guess_abstract(text)
    doi = find_doi(text[:20_000])
    return {
        "title": title,
        "authors": authors,
        "abstract": abstract,
        "doi": doi,
        "text": text[:MAX_STORED_TEXT],
    }


def _clean_meta(value: str) -> str:
    cleaned = " ".join(value.split())
    if cleaned.lower() in {"untitled", "microsoft word", "pdf", "document"}:
        return ""
    return cleaned


def _split_authors(value: str) -> list[str]:
    if not value.strip():
        return []
    parts = re.split(r"\s*(?:,|;|\band\b)\s*", value)
    return [part.strip() for part in parts if part.strip()]


def _guess_title(text: str) -> str:
    for line in text.splitlines():
        candidate = " ".join(line.split())
        if len(candidate) < 12 or len(candidate) > 240:
            continue
        lowered = candidate.lower()
        if lowered.startswith(("abstract", "introduction", "arxiv:", "doi:", "http")):
            continue
        letters = sum(character.isalpha() for character in candidate)
        if letters < 8:
            continue
        return candidate
    return ""


def _guess_abstract(text: str) -> str:
    match = re.search(r"\babstract\b[:\s]*", text, flags=re.IGNORECASE)
    if not match:
        return ""
    rest = text[match.end() : match.end() + 1800]
    stop = re.search(r"\n\s*(introduction|1\.?\s+introduction|keywords)\b", rest, flags=re.IGNORECASE)
    chunk = rest[: stop.start()] if stop else rest
    compact = " ".join(chunk.split())
    return compact[:1500]
