from fastapi import APIRouter, Depends, File, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import Settings
from app.schemas import (
    ApplyMetadata,
    BackupOut,
    CollectionIn,
    CollectionOut,
    CollectionUpdate,
    DashboardOut,
    DuplicateHit,
    DuplicateQuery,
    HealthOut,
    LookupRequest,
    MembershipChange,
    MetadataPreview,
    PathRequest,
    PickedPath,
    ProjectIn,
    ProjectOut,
    ProjectUpdate,
    RefreshPreview,
    RegisterPath,
    RelinkRequest,
    ReorderCollections,
    ResourceCreate,
    ResourceDetail,
    ResourcePage,
    ResourceSummary,
    ResourceUpdate,
    SearchResponse,
    TagIn,
    TagListItem,
)
from app.serialize import attachment_out, collection_out, detail, project_out, summary
from app.services.backup import backup_file, create_backup, list_backups
from app.services.dashboard import build_dashboard
from app.services.duplicates import find_duplicates
from app.services.files import open_with_os, pick_file_dialog, read_capped
from app.services.metadata import MetadataService
from app.services.organizing import OrganizationService
from app.services.resources import ResourceService
from app.services.search import search

router = APIRouter(prefix="/api")


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_db(request: Request):
    session = request.app.state.session_factory()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def resources(db: Session = Depends(get_db), settings: Settings = Depends(get_settings)) -> ResourceService:
    return ResourceService(db, settings)


def organization(db: Session = Depends(get_db)) -> OrganizationService:
    return OrganizationService(db)


def metadata(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MetadataService:
    return MetadataService(db, settings)


@router.get("/health", response_model=HealthOut)
def health(settings: Settings = Depends(get_settings)) -> HealthOut:
    return HealthOut(
        status="ok",
        database=str(settings.database_path),
        storage=str(settings.storage_dir),
        library_roots=[str(path) for path in settings.library_root_paths()],
    )


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(db: Session = Depends(get_db)) -> DashboardOut:
    return build_dashboard(db)


@router.post("/metadata/lookup", response_model=MetadataPreview)
def lookup(payload: LookupRequest, service: MetadataService = Depends(metadata)) -> MetadataPreview:
    return service.lookup(doi=payload.doi, url=payload.url)


@router.post("/metadata/duplicates", response_model=list[DuplicateHit])
def duplicates(payload: DuplicateQuery, db: Session = Depends(get_db)) -> list[DuplicateHit]:
    return find_duplicates(
        db,
        doi=payload.doi,
        title=payload.title,
        year=payload.year,
        sha256=payload.sha256,
        exclude_id=payload.exclude_id,
    )


@router.post("/metadata/pdf", response_model=MetadataPreview)
def inspect_pdf(
    file: UploadFile = File(...),
    service: MetadataService = Depends(metadata),
) -> MetadataPreview:
    payload = read_capped(file.file, service.settings.max_upload_bytes)
    return service.inspect_pdf_bytes(file.filename or "document.pdf", payload)


@router.post("/metadata/path", response_model=MetadataPreview)
def inspect_path(payload: PathRequest, service: MetadataService = Depends(metadata)) -> MetadataPreview:
    return service.inspect_path(payload.path)


@router.post("/files/pick", response_model=PickedPath)
def pick_file() -> PickedPath:
    return PickedPath(path=pick_file_dialog())


@router.get("/resources", response_model=ResourcePage)
def list_resources(
    q: str | None = None,
    status: str | None = None,
    type: str | None = None,
    tag_id: str | None = None,
    collection_id: str | None = None,
    project_id: str | None = None,
    sort: str = "added",
    limit: int = 50,
    offset: int = 0,
    service: ResourceService = Depends(resources),
) -> ResourcePage:
    rows, total = service.list_resources(
        q=q,
        status=status,
        resource_type=type,
        tag_id=tag_id,
        collection_id=collection_id,
        project_id=project_id,
        sort=sort,
        limit=min(limit, 200),
        offset=max(offset, 0),
    )
    return ResourcePage(items=[summary(row) for row in rows], total=total)


@router.post("/resources", response_model=ResourceDetail)
def create_resource(payload: ResourceCreate, service: ResourceService = Depends(resources)) -> ResourceDetail:
    return detail(service.create(payload), service.settings)


@router.get("/resources/{resource_id}", response_model=ResourceDetail)
def get_resource(resource_id: str, service: ResourceService = Depends(resources)) -> ResourceDetail:
    return detail(service.get(resource_id), service.settings)


@router.patch("/resources/{resource_id}", response_model=ResourceDetail)
def update_resource(
    resource_id: str,
    payload: ResourceUpdate,
    service: ResourceService = Depends(resources),
) -> ResourceDetail:
    return detail(service.update(resource_id, payload), service.settings)


@router.delete("/resources/{resource_id}", status_code=204)
def delete_resource(resource_id: str, service: ResourceService = Depends(resources)) -> None:
    service.delete(resource_id)


@router.post("/resources/{resource_id}/touch", response_model=ResourceSummary)
def touch_resource(resource_id: str, service: ResourceService = Depends(resources)) -> ResourceSummary:
    return summary(service.touch(resource_id))


@router.get("/resources/{resource_id}/related")
def related(resource_id: str, service: ResourceService = Depends(resources)) -> list[dict]:
    return [
        {"resource": summary(resource).model_dump(mode="json"), "reasons": reasons}
        for resource, reasons in service.related(resource_id)
    ]


@router.post("/resources/{resource_id}/metadata/preview", response_model=RefreshPreview)
def refresh_preview(
    resource_id: str,
    service: ResourceService = Depends(resources),
    meta: MetadataService = Depends(metadata),
) -> RefreshPreview:
    return service.refresh_preview(resource_id, meta)


@router.post("/resources/{resource_id}/metadata/apply", response_model=ResourceDetail)
def apply_metadata(
    resource_id: str,
    payload: ApplyMetadata,
    service: ResourceService = Depends(resources),
) -> ResourceDetail:
    return detail(service.apply_metadata(resource_id, payload), service.settings)


@router.post("/resources/{resource_id}/attachments", response_model=dict)
def upload_attachment(
    resource_id: str,
    file: UploadFile = File(...),
    service: ResourceService = Depends(resources),
) -> dict:
    attachment = service.add_upload(
        resource_id,
        file.filename or "file",
        read_capped(file.file, service.settings.max_upload_bytes),
        file.content_type,
    )
    return attachment_out(attachment, service.settings).model_dump(mode="json")


@router.post("/attachments/register", response_model=dict)
def register_attachment(payload: RegisterPath, service: ResourceService = Depends(resources)) -> dict:
    attachment = service.add_external(payload.resource_id, payload.path)
    return attachment_out(attachment, service.settings).model_dump(mode="json")


@router.get("/attachments/{attachment_id}/file")
def stream_attachment(attachment_id: str, service: ResourceService = Depends(resources)) -> FileResponse:
    attachment, path = service.require_attachment(attachment_id)
    return FileResponse(
        path,
        media_type=attachment.mime_type or "application/octet-stream",
        filename=attachment.filename,
        content_disposition_type="inline" if attachment.kind == "pdf" else "attachment",
    )


@router.post("/attachments/{attachment_id}/open")
def open_attachment(attachment_id: str, service: ResourceService = Depends(resources)) -> dict:
    _attachment, path = service.require_attachment(attachment_id)
    open_with_os(path)
    return {"opened": True}


@router.post("/attachments/{attachment_id}/relink", response_model=dict)
def relink_attachment(
    attachment_id: str,
    payload: RelinkRequest,
    service: ResourceService = Depends(resources),
) -> dict:
    attachment = service.relink(attachment_id, payload.path)
    return attachment_out(attachment, service.settings).model_dump(mode="json")


@router.delete("/attachments/{attachment_id}", status_code=204)
def delete_attachment(attachment_id: str, service: ResourceService = Depends(resources)) -> None:
    service.remove_attachment(attachment_id)


@router.get("/collections", response_model=list[CollectionOut])
def list_collections(service: OrganizationService = Depends(organization)) -> list[CollectionOut]:
    return [collection_out(item) for item in service.list_collections()]


@router.post("/collections", response_model=CollectionOut)
def create_collection(payload: CollectionIn, service: OrganizationService = Depends(organization)) -> CollectionOut:
    created = service.create_collection(payload)
    created.resources = []
    return collection_out(created)


@router.patch("/collections/{collection_id}", response_model=CollectionOut)
def update_collection(
    collection_id: str,
    payload: CollectionUpdate,
    service: OrganizationService = Depends(organization),
) -> CollectionOut:
    updated = service.update_collection(collection_id, payload)
    return collection_out(next(item for item in service.list_collections() if item.id == updated.id))


@router.delete("/collections/{collection_id}", status_code=204)
def delete_collection(collection_id: str, service: OrganizationService = Depends(organization)) -> None:
    service.delete_collection(collection_id)


@router.post("/collections/reorder", status_code=204)
def reorder_collections(payload: ReorderCollections, service: OrganizationService = Depends(organization)) -> None:
    service.reorder(payload)


@router.post("/collections/membership", status_code=204)
def change_membership(payload: MembershipChange, service: OrganizationService = Depends(organization)) -> None:
    service.change_membership(payload)


@router.delete("/collections/{collection_id}/resources/{resource_id}", status_code=204)
def remove_membership(
    collection_id: str,
    resource_id: str,
    service: OrganizationService = Depends(organization),
) -> None:
    service.remove_membership(collection_id, resource_id)


@router.get("/tags", response_model=list[TagListItem])
def list_tags(service: OrganizationService = Depends(organization)) -> list[TagListItem]:
    return [
        TagListItem(id=tag.id, name=tag.name, color=tag.color, resource_count=count)
        for tag, count in service.list_tags()
    ]


@router.post("/tags", response_model=TagListItem)
def create_tag(payload: TagIn, service: OrganizationService = Depends(organization)) -> TagListItem:
    tag = service.create_tag(payload)
    count = next(item_count for item, item_count in service.list_tags() if item.id == tag.id)
    return TagListItem(id=tag.id, name=tag.name, color=tag.color, resource_count=count)


@router.delete("/tags/{tag_id}", status_code=204)
def delete_tag(tag_id: str, service: OrganizationService = Depends(organization)) -> None:
    service.delete_tag(tag_id)


@router.get("/projects", response_model=list[ProjectOut])
def list_projects(service: OrganizationService = Depends(organization)) -> list[ProjectOut]:
    return [project_out(item) for item in service.list_projects()]


@router.post("/projects", response_model=ProjectOut)
def create_project(payload: ProjectIn, service: OrganizationService = Depends(organization)) -> ProjectOut:
    created = service.create_project(payload)
    created.resources = []
    return project_out(created)


@router.patch("/projects/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    service: OrganizationService = Depends(organization),
) -> ProjectOut:
    service.update_project(project_id, payload)
    return project_out(next(item for item in service.list_projects() if item.id == project_id))


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: str, service: OrganizationService = Depends(organization)) -> None:
    service.delete_project(project_id)


@router.post("/projects/{project_id}/resources/{resource_id}", status_code=204)
def add_project_resource(
    project_id: str,
    resource_id: str,
    service: OrganizationService = Depends(organization),
) -> None:
    service.add_project_resource(project_id, resource_id)


@router.delete("/projects/{project_id}/resources/{resource_id}", status_code=204)
def remove_project_resource(
    project_id: str,
    resource_id: str,
    service: OrganizationService = Depends(organization),
) -> None:
    service.remove_project_resource(project_id, resource_id)


@router.get("/search", response_model=SearchResponse)
def search_library(
    q: str = "",
    type: str | None = None,
    limit: int = 30,
    db: Session = Depends(get_db),
) -> SearchResponse:
    return SearchResponse(query=q, items=search(db, q, entity_type=type, limit=min(limit, 50)))


@router.post("/maintenance/backup", response_model=BackupOut)
def backup(settings: Settings = Depends(get_settings)) -> BackupOut:
    path = create_backup(settings)
    listed = next(item for item in list_backups(settings) if item.filename == path.name)
    return listed


@router.get("/maintenance/backups", response_model=list[BackupOut])
def backups(settings: Settings = Depends(get_settings)) -> list[BackupOut]:
    return list_backups(settings)


@router.get("/maintenance/backups/{filename}")
def download_backup(filename: str, settings: Settings = Depends(get_settings)) -> FileResponse:
    path = backup_file(settings, filename)
    return FileResponse(path, media_type="application/zip", filename=path.name)
