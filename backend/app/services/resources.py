from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.config import Settings
from app.errors import AppError
from app.models import (
    Attachment,
    AttachmentText,
    Author,
    Collection,
    CollectionResource,
    MetadataEvent,
    Project,
    ProjectResource,
    Resource,
    ResourceAuthor,
    ResourceKeyword,
    Relationship,
    ResourceTag,
    Tag,
)
from app.models.tables import utcnow
from app.schemas import (
    TRACKED_FIELDS,
    ApplyMetadata,
    Draft,
    FieldDiff,
    RefreshPreview,
    ResourceCreate,
    ResourceUpdate,
)
from app.services.duplicates import find_duplicates
from app.services.files import (
    discard_incoming,
    incoming_file,
    move_into_storage,
    remove_managed_file,
    resolve_allowed_file,
    sha256_file,
    write_managed_bytes,
)
from app.services.indexing import drop_resource_document, reindex_resource
from app.services.knowledge import detach_target
from app.services.metadata import FIELD_LABELS, MetadataService
from app.services.pdf_extract import extract_pdf
from app.textutil import normalize_doi, normalize_text, safe_filename

_LOAD = (
    selectinload(Resource.authorships).selectinload(ResourceAuthor.author),
    selectinload(Resource.keywords),
    selectinload(Resource.tag_links).selectinload(ResourceTag.tag),
    selectinload(Resource.attachments),
    selectinload(Resource.collection_links).selectinload(CollectionResource.collection),
    selectinload(Resource.project_links).selectinload(ProjectResource.project),
)


class ResourceService:
    def __init__(self, session: Session, settings: Settings) -> None:
        self.session = session
        self.settings = settings

    def get(self, resource_id: str) -> Resource:
        resource = self.session.scalar(select(Resource).where(Resource.id == resource_id).options(*_LOAD))
        if resource is None:
            raise AppError("That resource is not in the library.", status_code=404, code="not_found")
        return resource

    def create(self, payload: ResourceCreate) -> Resource:
        if payload.attachment_token and payload.external_path:
            raise AppError(
                "Choose either an uploaded file or an existing path, not both.",
                status_code=400,
                code="conflicting_file",
            )
        resource = Resource(
            type=payload.type,
            title=payload.title.strip(),
            normalized_title=normalize_text(payload.title),
            year=payload.year,
            citation_count=payload.citation_count,
            abstract=_blank(payload.abstract),
            doi=_blank(payload.doi),
            doi_normalized=normalize_doi(payload.doi),
            url=_blank(payload.url),
            publisher=_blank(payload.publisher),
            venue=_blank(payload.venue),
            reading_status=payload.reading_status,
            priority=payload.priority,
            rating=payload.rating,
            personal_notes=_blank(payload.personal_notes),
            reading_progress=payload.reading_progress,
            key_takeaways=_blank(payload.key_takeaways),
            open_questions=_blank(payload.open_questions),
            findings=_blank(payload.findings),
            limitations=_blank(payload.limitations),
            field_origins=_initial_origins(payload),
            date_added=utcnow(),
            date_modified=utcnow(),
        )
        self.session.add(resource)
        self.session.flush()
        self._replace_authors(resource, payload.authors)
        self._replace_keywords(resource, payload.keywords)
        self._replace_tags(resource, payload.tag_ids)
        for collection_id in payload.collection_ids:
            self._add_to_collection(resource.id, collection_id)
        for project_id in payload.project_ids:
            self._add_to_project(resource.id, project_id)
        if payload.attachment_token:
            self._attach_token(resource, payload.attachment_token)
        if payload.external_path:
            self._attach_external(resource, payload.external_path)
        if payload.metadata_source or payload.field_origins:
            self.session.add(
                MetadataEvent(
                    resource_id=resource.id,
                    action="create",
                    source=payload.metadata_source or "manual",
                    detail={"fields": resource.field_origins},
                )
            )
        self.session.flush()
        stored = self.get(resource.id)
        reindex_resource(self.session, stored)
        self.session.commit()
        return self.get(resource.id)

    def update(self, resource_id: str, payload: ResourceUpdate) -> Resource:
        resource = self.get(resource_id)
        data = payload.model_dump(exclude_unset=True)
        origins = dict(resource.field_origins or {})
        bibliographic = {
            "type",
            "title",
            "year",
            "abstract",
            "doi",
            "url",
            "publisher",
            "venue",
            "authors",
            "keywords",
        }
        for field, value in data.items():
            if field == "authors":
                self._replace_authors(resource, value or [])
            elif field == "keywords":
                self._replace_keywords(resource, value or [])
            elif field == "tag_ids":
                self._replace_tags(resource, value or [])
            elif field == "title":
                resource.title = value.strip()
                resource.normalized_title = normalize_text(value)
            elif field == "doi":
                resource.doi = _blank(value)
                resource.doi_normalized = normalize_doi(value)
            elif field in {"abstract", "url", "publisher", "venue", "personal_notes", "key_takeaways", "open_questions", "findings", "limitations"}:
                setattr(resource, field, _blank(value))
            else:
                setattr(resource, field, value)
            if field in bibliographic:
                origins[field] = "manual"
        resource.field_origins = origins
        resource.date_modified = utcnow()
        self.session.flush()
        stored = self.get(resource.id)
        reindex_resource(self.session, stored)
        self.session.commit()
        return self.get(resource.id)

    def delete(self, resource_id: str) -> None:
        resource = self.get(resource_id)
        for attachment in list(resource.attachments):
            remove_managed_file(self.settings, attachment)
        detach_target(self.session, "resource", resource.id)
        self.session.execute(
            delete(Relationship).where(
                or_(
                    and_(Relationship.source_type == "resource", Relationship.source_id == resource.id),
                    and_(Relationship.target_type == "resource", Relationship.target_id == resource.id),
                )
            )
        )
        drop_resource_document(self.session, resource.id)
        self.session.delete(resource)
        self.session.commit()

    def touch(self, resource_id: str) -> Resource:
        resource = self.get(resource_id)
        resource.last_accessed_at = utcnow()
        self.session.commit()
        return self.get(resource.id)

    def list_resources(
        self,
        *,
        q: str | None = None,
        status: str | None = None,
        resource_type: str | None = None,
        tag_id: str | None = None,
        collection_id: str | None = None,
        project_id: str | None = None,
        sort: str = "added",
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Resource], int]:
        from app.services.search import matching_ids

        stmt = select(Resource).options(
            selectinload(Resource.authorships).selectinload(ResourceAuthor.author),
            selectinload(Resource.tag_links).selectinload(ResourceTag.tag),
        )
        if q:
            ids = matching_ids(self.session, q, entity_type="resource")
            if not ids:
                return [], 0
            stmt = stmt.where(Resource.id.in_(ids))
        if status:
            stmt = stmt.where(Resource.reading_status == status)
        if resource_type:
            stmt = stmt.where(Resource.type == resource_type)
        if tag_id:
            stmt = stmt.join(ResourceTag).where(ResourceTag.tag_id == tag_id)
        if collection_id:
            stmt = stmt.join(CollectionResource).where(CollectionResource.collection_id == collection_id)
        if project_id:
            stmt = stmt.join(ProjectResource).where(ProjectResource.resource_id == Resource.id).where(
                ProjectResource.project_id == project_id
            )
        stmt = stmt.distinct()
        count_stmt = select(func.count()).select_from(stmt.order_by(None).subquery())
        total = self.session.scalar(count_stmt) or 0
        order = {
            "title": Resource.title.asc(),
            "year": Resource.year.desc().nullslast(),
            "modified": Resource.date_modified.desc(),
            "added": Resource.date_added.desc(),
        }.get(sort, Resource.date_added.desc())
        rows = self.session.scalars(stmt.order_by(order).limit(limit).offset(offset)).all()
        return list(rows), total

    def related(self, resource_id: str, limit: int = 6) -> list[tuple[Resource, list[str]]]:
        resource = self.get(resource_id)
        author_ids = [link.author_id for link in resource.authorships]
        keyword_norms = [item.normalized for item in resource.keywords]
        tag_ids = [link.tag_id for link in resource.tag_links]
        scores: dict[str, list[str]] = {}

        def add(resource_ids: list[str], reason: str) -> None:
            for candidate_id in resource_ids:
                if candidate_id == resource_id:
                    continue
                scores.setdefault(candidate_id, [])
                if reason not in scores[candidate_id]:
                    scores[candidate_id].append(reason)

        if author_ids:
            rows = self.session.execute(
                select(ResourceAuthor.resource_id, Author.name)
                .join(Author, Author.id == ResourceAuthor.author_id)
                .where(ResourceAuthor.author_id.in_(author_ids))
            ).all()
            for candidate_id, name in rows:
                add([candidate_id], f"Shared author {name}")
        if keyword_norms:
            rows = self.session.execute(
                select(ResourceKeyword.resource_id, ResourceKeyword.keyword).where(
                    ResourceKeyword.normalized.in_(keyword_norms)
                )
            ).all()
            for candidate_id, keyword in rows:
                add([candidate_id], f"Shared keyword {keyword}")
        if tag_ids:
            rows = self.session.execute(
                select(ResourceTag.resource_id, Tag.name)
                .join(Tag, Tag.id == ResourceTag.tag_id)
                .where(ResourceTag.tag_id.in_(tag_ids))
            ).all()
            for candidate_id, name in rows:
                add([candidate_id], f"Shared tag {name}")

        ranked = sorted(scores.items(), key=lambda item: len(item[1]), reverse=True)[:limit]
        results: list[tuple[Resource, list[str]]] = []
        for candidate_id, reasons in ranked:
            candidate = self.session.scalar(
                select(Resource)
                .where(Resource.id == candidate_id)
                .options(
                    selectinload(Resource.authorships).selectinload(ResourceAuthor.author),
                    selectinload(Resource.tag_links).selectinload(ResourceTag.tag),
                )
            )
            if candidate is not None:
                results.append((candidate, reasons[:3]))
        return results

    def refresh_preview(self, resource_id: str, metadata: MetadataService) -> RefreshPreview:
        resource = self.get(resource_id)
        draft, origins, providers, warnings = metadata.fetch_for_resource(resource.doi, resource.url)
        diffs: list[FieldDiff] = []
        current_origins = resource.field_origins or {}
        current_draft = _draft_from_resource(resource)
        for field in TRACKED_FIELDS:
            current = _display(getattr(current_draft, field))
            proposed = _display(getattr(draft, field))
            if not proposed or current == proposed:
                continue
            locked = current_origins.get(field) == "manual" and bool(current)
            diffs.append(
                FieldDiff(
                    field=field,
                    label=FIELD_LABELS.get(field, field),
                    current=current,
                    proposed=proposed,
                    source=origins.get(field, providers[0] if providers else "manual"),
                    locked=locked,
                )
            )
        if not diffs:
            warnings.append("The providers agree with what you already have.")
        return RefreshPreview(
            diffs=diffs,
            draft=draft,
            field_origins=origins,
            providers=providers,
            warnings=warnings,
        )

    def apply_metadata(self, resource_id: str, payload: ApplyMetadata) -> Resource:
        resource = self.get(resource_id)
        origins = dict(resource.field_origins or {})
        accepted: list[str] = []
        for field in payload.fields:
            if field not in TRACKED_FIELDS:
                continue
            current_value = _display(getattr(_draft_from_resource(resource), field))
            if origins.get(field) == "manual" and current_value:
                continue
            incoming = getattr(payload.draft, field)
            if field == "authors":
                self._replace_authors(resource, list(incoming or []))
            elif field == "keywords":
                self._replace_keywords(resource, list(incoming or []))
            elif field == "title":
                if not str(incoming).strip():
                    continue
                resource.title = str(incoming).strip()
                resource.normalized_title = normalize_text(resource.title)
            elif field == "doi":
                resource.doi = _blank(incoming)
                resource.doi_normalized = normalize_doi(incoming)
            elif field == "year":
                resource.year = incoming
            elif field == "type":
                resource.type = incoming
            else:
                setattr(resource, field, _blank(incoming) if isinstance(incoming, str) else incoming)
            origins[field] = payload.field_origins.get(field, "manual")
            accepted.append(field)
        resource.field_origins = origins
        resource.date_modified = utcnow()
        self.session.add(
            MetadataEvent(
                resource_id=resource.id,
                action="apply",
                source=",".join(sorted({payload.field_origins.get(field, "manual") for field in accepted})) or "manual",
                detail={"fields": accepted},
            )
        )
        self.session.flush()
        stored = self.get(resource.id)
        reindex_resource(self.session, stored)
        self.session.commit()
        return self.get(resource.id)

    def add_upload(self, resource_id: str, filename: str, payload: bytes, mime_type: str | None) -> Attachment:
        self._check_size(len(payload))
        resource = self.get(resource_id)
        attachment = Attachment(
            resource_id=resource.id,
            kind="pdf" if payload.startswith(b"%PDF") or filename.lower().endswith(".pdf") else "file",
            storage_mode="managed",
            filename=safe_filename(filename),
            mime_type=mime_type,
            byte_size=len(payload),
            sha256=__import__("hashlib").sha256(payload).hexdigest(),
        )
        self.session.add(attachment)
        self.session.flush()
        attachment.stored_relative_path = write_managed_bytes(
            self.settings, resource.id, attachment.id, filename, payload
        )
        if attachment.kind == "pdf":
            path = incoming_path_from_relative(self.settings, attachment.stored_relative_path)
            extracted = extract_pdf(path)
            self.session.add(
                AttachmentText(attachment_id=attachment.id, content=str(extracted.get("text") or ""))
            )
        self.session.flush()
        reindex_resource(self.session, self.get(resource.id))
        self.session.commit()
        return attachment

    def add_external(self, resource_id: str, path: str) -> Attachment:
        resource = self.get(resource_id)
        return self._attach_external(resource, path, commit=True)

    def remove_attachment(self, attachment_id: str) -> None:
        attachment = self.session.get(Attachment, attachment_id)
        if attachment is None:
            raise AppError("That file is not attached.", status_code=404, code="not_found")
        resource_id = attachment.resource_id
        remove_managed_file(self.settings, attachment)
        self.session.delete(attachment)
        self.session.flush()
        reindex_resource(self.session, self.get(resource_id))
        self.session.commit()

    def relink(self, attachment_id: str, path: str) -> Attachment:
        attachment = self.session.get(Attachment, attachment_id)
        if attachment is None:
            raise AppError("That file is not attached.", status_code=404, code="not_found")
        if attachment.storage_mode != "external":
            raise AppError(
                "Managed copies stay in Folio storage. Upload a replacement instead.",
                status_code=400,
                code="not_external",
            )
        resolved = resolve_allowed_file(self.settings, path)
        attachment.external_path = str(resolved)
        attachment.filename = resolved.name
        attachment.byte_size = resolved.stat().st_size
        attachment.sha256 = sha256_file(resolved)
        attachment.kind = "pdf" if resolved.suffix.lower() == ".pdf" else "file"
        if attachment.kind == "pdf":
            extracted = extract_pdf(resolved)
            text = self.session.get(AttachmentText, attachment.id)
            if text is None:
                self.session.add(AttachmentText(attachment_id=attachment.id, content=str(extracted.get("text") or "")))
            else:
                text.content = str(extracted.get("text") or "")
                text.extracted_at = datetime.now(timezone.utc)
        self.session.flush()
        reindex_resource(self.session, self.get(attachment.resource_id))
        self.session.commit()
        return attachment

    def require_attachment(self, attachment_id: str) -> tuple[Attachment, object]:
        from pathlib import Path

        attachment = self.session.get(Attachment, attachment_id)
        if attachment is None:
            raise AppError("That file is not attached.", status_code=404, code="not_found")
        from app.services.files import attachment_path

        path = attachment_path(self.settings, attachment)
        if path is None or not Path(path).is_file():
            raise AppError(
                "The file is missing. Relink it if it moved, or upload it again.",
                status_code=404,
                code="file_missing",
            )
        return attachment, path

    def _attach_token(self, resource: Resource, token: str) -> Attachment:
        source = incoming_file(self.settings, token)
        payload_size = source.stat().st_size
        digest = sha256_file(source)
        attachment = Attachment(
            resource_id=resource.id,
            kind="pdf" if source.suffix.lower() == ".pdf" else "file",
            storage_mode="managed",
            filename=source.name,
            mime_type="application/pdf" if source.suffix.lower() == ".pdf" else None,
            byte_size=payload_size,
            sha256=digest,
        )
        self.session.add(attachment)
        self.session.flush()
        attachment.stored_relative_path = move_into_storage(
            self.settings, source, resource.id, attachment.id, source.name
        )
        discard_incoming(self.settings, token)
        if attachment.kind == "pdf":
            path = incoming_path_from_relative(self.settings, attachment.stored_relative_path)
            extracted = extract_pdf(path)
            self.session.add(AttachmentText(attachment_id=attachment.id, content=str(extracted.get("text") or "")))
        return attachment

    def _attach_external(self, resource: Resource, path: str, commit: bool = False) -> Attachment:
        resolved = resolve_allowed_file(self.settings, path)
        attachment = Attachment(
            resource_id=resource.id,
            kind="pdf" if resolved.suffix.lower() == ".pdf" else "file",
            storage_mode="external",
            filename=resolved.name,
            mime_type="application/pdf" if resolved.suffix.lower() == ".pdf" else None,
            byte_size=resolved.stat().st_size,
            sha256=sha256_file(resolved),
            external_path=str(resolved),
        )
        self.session.add(attachment)
        self.session.flush()
        if attachment.kind == "pdf":
            extracted = extract_pdf(resolved)
            self.session.add(AttachmentText(attachment_id=attachment.id, content=str(extracted.get("text") or "")))
        if commit:
            reindex_resource(self.session, self.get(resource.id))
            self.session.commit()
            return self.session.get(Attachment, attachment.id)  # type: ignore[return-value]
        return attachment

    def _replace_authors(self, resource: Resource, names: list[str]) -> None:
        resource.authorships.clear()
        self.session.flush()
        seen: set[str] = set()
        position = 0
        for raw in names:
            name = " ".join(raw.split())
            if not name:
                continue
            normalized = normalize_text(name)
            if not normalized or normalized in seen:
                continue
            seen.add(normalized)
            author = self.session.scalar(select(Author).where(Author.normalized_name == normalized))
            if author is None:
                author = Author(name=name, normalized_name=normalized)
                self.session.add(author)
                self.session.flush()
            resource.authorships.append(ResourceAuthor(author=author, position=position))
            position += 1

    def _replace_keywords(self, resource: Resource, keywords: list[str]) -> None:
        resource.keywords.clear()
        self.session.flush()
        seen: set[str] = set()
        for raw in keywords:
            keyword = " ".join(raw.split())
            normalized = normalize_text(keyword)
            if not keyword or not normalized or normalized in seen:
                continue
            seen.add(normalized)
            resource.keywords.append(ResourceKeyword(keyword=keyword[:200], normalized=normalized[:200]))

    def _replace_tags(self, resource: Resource, tag_ids: list[str]) -> None:
        resource.tag_links.clear()
        self.session.flush()
        for tag_id in dict.fromkeys(tag_ids):
            tag = self.session.get(Tag, tag_id)
            if tag is None:
                raise AppError("One of the tags no longer exists.", status_code=400, code="unknown_tag")
            resource.tag_links.append(ResourceTag(tag=tag))

    def _add_to_collection(self, resource_id: str, collection_id: str) -> None:
        collection = self.session.get(Collection, collection_id)
        if collection is None:
            raise AppError("One of the collections no longer exists.", status_code=400, code="unknown_collection")
        exists = self.session.get(CollectionResource, (collection_id, resource_id))
        if exists is None:
            self.session.add(CollectionResource(collection_id=collection_id, resource_id=resource_id))

    def _add_to_project(self, resource_id: str, project_id: str) -> None:
        project = self.session.get(Project, project_id)
        if project is None:
            raise AppError("One of the projects no longer exists.", status_code=400, code="unknown_project")
        exists = self.session.get(ProjectResource, (project_id, resource_id))
        if exists is None:
            self.session.add(ProjectResource(project_id=project_id, resource_id=resource_id))

    def _check_size(self, size: int) -> None:
        if size > self.settings.max_upload_bytes:
            raise AppError("That file is larger than the 80 MB limit.", status_code=413, code="file_too_large")


def _blank(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _initial_origins(payload: ResourceCreate) -> dict[str, str]:
    source = payload.metadata_source or "manual"
    origins = dict(payload.field_origins)
    draft = Draft(
        type=payload.type,
        title=payload.title,
        year=payload.year,
        abstract=payload.abstract,
        doi=payload.doi,
        url=payload.url,
        publisher=payload.publisher,
        venue=payload.venue,
        authors=payload.authors,
        keywords=payload.keywords,
    )
    for field in TRACKED_FIELDS:
        value = getattr(draft, field)
        present = value not in (None, "", [])
        if field not in origins and present:
            origins[field] = source
    return origins


def _draft_from_resource(resource: Resource) -> Draft:
    return Draft(
        type=resource.type,  # type: ignore[arg-type]
        title=resource.title,
        year=resource.year,
        abstract=resource.abstract,
        doi=resource.doi,
        url=resource.url,
        publisher=resource.publisher,
        venue=resource.venue,
        authors=[link.author.name for link in resource.authorships if link.author],
        keywords=[item.keyword for item in resource.keywords],
    )


def _display(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        return ", ".join(str(item) for item in value)
    return str(value)


def incoming_path_from_relative(settings: Settings, relative: str):
    return settings.storage_dir / relative
