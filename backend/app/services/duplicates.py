from __future__ import annotations

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Attachment, Resource
from app.schemas import DuplicateHit
from app.textutil import normalize_doi, normalize_text


def find_duplicates(
    session: Session,
    *,
    doi: str | None = None,
    title: str | None = None,
    year: int | None = None,
    sha256: str | None = None,
    exclude_id: str | None = None,
) -> list[DuplicateHit]:
    hits: dict[str, DuplicateHit] = {}
    normalized_doi = normalize_doi(doi)
    if normalized_doi:
        rows = session.scalars(
            select(Resource).where(Resource.doi_normalized == normalized_doi)
        ).all()
        for row in rows:
            if row.id == exclude_id:
                continue
            hits[row.id] = _hit(row, "Same DOI")

    if sha256:
        attachments = session.scalars(select(Attachment).where(Attachment.sha256 == sha256)).all()
        for attachment in attachments:
            if attachment.resource_id == exclude_id:
                continue
            resource = session.get(Resource, attachment.resource_id)
            if resource is None:
                continue
            hits.setdefault(resource.id, _hit(resource, "Same file"))

    normalized_title = normalize_text(title or "")
    if len(normalized_title) >= 12:
        query = select(Resource).where(Resource.normalized_title == normalized_title)
        if year is not None:
            query = query.where(or_(Resource.year == year, Resource.year.is_(None)))
        rows = session.scalars(query).all()
        for row in rows:
            if row.id == exclude_id or row.id in hits:
                continue
            hits[row.id] = _hit(row, "Same title")

    return list(hits.values())[:8]


def _hit(resource: Resource, reason: str) -> DuplicateHit:
    return DuplicateHit(id=resource.id, title=resource.title, year=resource.year, doi=resource.doi, reason=reason)
