from sqlalchemy import text
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import Resource
from app.schemas import SearchHit
from app.textutil import fts_query


def matching_ids(session: Session, query: str, entity_type: str | None = None) -> list[str]:
    return [hit.entity_id for hit in search(session, query, entity_type=entity_type)]


def search(session: Session, query: str, entity_type: str | None = None, limit: int = 30) -> list[SearchHit]:
    match = fts_query(query)
    if not match:
        return []
    statement = text(
        """
        SELECT d.entity_type, d.entity_id, d.title,
               snippet(search_fts, 1, '[[', ']]', '…', 18) AS snippet
        FROM search_fts
        JOIN search_documents AS d ON d.id = search_fts.rowid
        WHERE search_fts MATCH :match
          AND (:entity_type = '' OR d.entity_type = :entity_type)
        ORDER BY bm25(search_fts)
        LIMIT :limit
        """
    )
    try:
        rows = session.execute(
            statement,
            {"match": match, "entity_type": entity_type or "", "limit": limit},
        ).all()
    except Exception as exc:  # noqa: BLE001
        message = str(exc).lower()
        if "fts5" in message or "malformed" in message:
            raise AppError("That search could not be parsed.", status_code=400, code="bad_query") from exc
        raise
    hits: list[SearchHit] = []
    for row in rows:
        status = None
        year = None
        resource_type = None
        if row.entity_type == "resource":
            resource = session.get(Resource, row.entity_id)
            if resource is not None:
                status = resource.reading_status
                year = resource.year
                resource_type = resource.type
        hits.append(
            SearchHit(
                entity_type=row.entity_type,
                entity_id=row.entity_id,
                title=row.title,
                snippet=row.snippet or "",
                reading_status=status,
                year=year,
                resource_type=resource_type,
            )
        )
    return hits
