from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AttachmentText, SearchDocument

MAX_INDEX_TEXT = 50_000


def reindex_resource(session: Session, resource) -> None:  # type: ignore[no-untyped-def]
    authors = ", ".join(link.author.name for link in resource.authorships if link.author)
    keywords = ", ".join(item.keyword for item in resource.keywords)
    tags = ", ".join(link.tag.name for link in resource.tag_links if link.tag)
    collections = ", ".join(
        link.collection.name for link in resource.collection_links if link.collection
    )
    projects = ", ".join(link.project.name for link in resource.project_links if link.project)
    pdf_chunks: list[str] = []
    for attachment in resource.attachments:
        text = session.get(AttachmentText, attachment.id)
        if text and text.content:
            pdf_chunks.append(text.content[:MAX_INDEX_TEXT])
    body = "\n".join(
        part
        for part in (
            authors,
            resource.abstract or "",
            keywords,
            tags,
            collections,
            projects,
            resource.personal_notes or "",
            resource.key_takeaways or "",
            resource.open_questions or "",
            resource.findings or "",
            resource.limitations or "",
            resource.doi or "",
            resource.url or "",
            resource.venue or "",
            resource.publisher or "",
            "\n".join(pdf_chunks),
        )
        if part
    )
    existing = session.scalar(
        select(SearchDocument).where(
            SearchDocument.entity_type == "resource",
            SearchDocument.entity_id == resource.id,
        )
    )
    if existing is None:
        session.add(
            SearchDocument(
                entity_type="resource",
                entity_id=resource.id,
                title=resource.title,
                body=body,
            )
        )
    else:
        existing.title = resource.title
        existing.body = body


def upsert_document(session: Session, entity_type: str, entity_id: str, title: str, body: str) -> None:
    existing = session.scalar(
        select(SearchDocument).where(
            SearchDocument.entity_type == entity_type,
            SearchDocument.entity_id == entity_id,
        )
    )
    if existing is None:
        session.add(SearchDocument(entity_type=entity_type, entity_id=entity_id, title=title, body=body))
    else:
        existing.title = title
        existing.body = body


def drop_document(session: Session, entity_type: str, entity_id: str) -> None:
    existing = session.scalar(
        select(SearchDocument).where(
            SearchDocument.entity_type == entity_type,
            SearchDocument.entity_id == entity_id,
        )
    )
    if existing is not None:
        session.delete(existing)


def drop_resource_document(session: Session, resource_id: str) -> None:
    drop_document(session, "resource", resource_id)
