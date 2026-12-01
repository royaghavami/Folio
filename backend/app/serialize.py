from pathlib import Path

from app.config import Settings
from app.models import Attachment, Collection, Project, Resource
from app.schemas import AttachmentOut, CollectionOut, MembershipOut, ProjectOut, ResourceDetail, ResourceSummary, TagOut
from app.services.files import attachment_path


def summary(resource: Resource) -> ResourceSummary:
    return ResourceSummary(
        id=resource.id,
        type=resource.type,
        title=resource.title,
        year=resource.year,
        venue=resource.venue,
        doi=resource.doi,
        authors=[link.author.name for link in resource.authorships if link.author],
        reading_status=resource.reading_status,
        priority=resource.priority,
        rating=resource.rating,
        reading_progress=resource.reading_progress,
        date_added=resource.date_added,
        date_modified=resource.date_modified,
        last_accessed_at=resource.last_accessed_at,
        tags=[TagOut(id=link.tag.id, name=link.tag.name, color=link.tag.color) for link in resource.tag_links if link.tag],
    )


def detail(resource: Resource, settings: Settings) -> ResourceDetail:
    base = summary(resource)
    return ResourceDetail(
        **base.model_dump(),
        abstract=resource.abstract,
        url=resource.url,
        publisher=resource.publisher,
        personal_notes=resource.personal_notes,
        key_takeaways=resource.key_takeaways,
        open_questions=resource.open_questions,
        findings=resource.findings,
        limitations=resource.limitations,
        citation_count=resource.citation_count,
        keywords=[item.keyword for item in resource.keywords],
        field_origins=dict(resource.field_origins or {}),
        attachments=[attachment_out(item, settings) for item in resource.attachments],
        collections=[
            MembershipOut(id=link.collection.id, name=link.collection.name)
            for link in resource.collection_links
            if link.collection
        ],
        projects=[
            MembershipOut(id=link.project.id, name=link.project.name)
            for link in resource.project_links
            if link.project
        ],
    )


def attachment_out(attachment: Attachment, settings: Settings) -> AttachmentOut:
    path = attachment_path(settings, attachment)
    return AttachmentOut(
        id=attachment.id,
        kind=attachment.kind,
        storage_mode=attachment.storage_mode,
        filename=attachment.filename,
        mime_type=attachment.mime_type,
        byte_size=attachment.byte_size,
        sha256=attachment.sha256,
        external_path=attachment.external_path,
        available=path is not None and Path(path).is_file(),
        created_at=attachment.created_at,
    )


def collection_out(collection: Collection) -> CollectionOut:
    return CollectionOut(
        id=collection.id,
        name=collection.name,
        description=collection.description,
        parent_id=collection.parent_id,
        position=collection.position,
        resource_ids=[link.resource_id for link in collection.resources],
    )


def project_out(project: Project) -> ProjectOut:
    return ProjectOut(
        id=project.id,
        name=project.name,
        description=project.description,
        status=project.status,
        resource_ids=[link.resource_id for link in project.resources],
        created_at=project.created_at,
        updated_at=project.updated_at,
    )
