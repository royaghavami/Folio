from fastapi import APIRouter, Depends, File, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from app.errors import AppError
from app.services.note_images import MAX_IMAGE_BYTES, image_file, save_image

from app.schemas import (
    DictionaryDetail,
    DictionaryIn,
    DictionaryPage,
    DictionarySummary,
    DictionaryUpdate,
    NoteDetail,
    NoteIn,
    NotePage,
    NoteSummary,
    NoteUpdate,
    ResourceKnowledge,
)
from app.services.knowledge import (
    DictionaryService,
    NoteService,
    dictionary_detail,
    dictionary_summary,
    note_detail,
    note_summary,
    resource_knowledge,
)

router = APIRouter(prefix="/api")


@router.post("/note-images")
def upload_note_image(request: Request, file: UploadFile = File(...)) -> dict:
    limit = min(MAX_IMAGE_BYTES, request.app.state.settings.max_upload_bytes)
    payload = file.file.read(limit + 1)
    if len(payload) > limit:
        raise AppError("That image is too large (maximum 10 MB).", status_code=413, code="file_too_large")
    name = save_image(request.app.state.settings, payload)
    return {"url": f"/api/note-images/{name}", "filename": file.filename or "Figure"}


@router.get("/note-images/{name}")
def get_note_image(name: str, request: Request) -> FileResponse:
    path, media_type = image_file(request.app.state.settings, name)
    return FileResponse(path, media_type=media_type, headers={"X-Content-Type-Options": "nosniff"})


def get_db(request: Request):
    session = request.app.state.session_factory()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def notes(db: Session = Depends(get_db)) -> NoteService:
    return NoteService(db)


def dictionary(db: Session = Depends(get_db)) -> DictionaryService:
    return DictionaryService(db)


@router.get("/notes", response_model=NotePage)
def list_notes(
    q: str | None = None,
    type: str | None = None,
    tag_id: str | None = None,
    archived: bool = False,
    pinned: bool | None = None,
    sort: str = "modified",
    limit: int = 50,
    offset: int = 0,
    service: NoteService = Depends(notes),
) -> NotePage:
    rows, total = service.list_notes(
        q=q,
        note_type=type,
        tag_id=tag_id,
        archived=archived,
        pinned=pinned,
        sort=sort,
        limit=min(limit, 200),
        offset=max(offset, 0),
    )
    return NotePage(items=[note_summary(row) for row in rows], total=total)


@router.post("/notes", response_model=NoteDetail)
def create_note(payload: NoteIn, service: NoteService = Depends(notes)) -> NoteDetail:
    note = service.create(payload)
    return note_detail(service.session, note)


@router.get("/notes/{note_id}", response_model=NoteDetail)
def get_note(note_id: str, service: NoteService = Depends(notes)) -> NoteDetail:
    return note_detail(service.session, service.get(note_id))


@router.patch("/notes/{note_id}", response_model=NoteDetail)
def update_note(note_id: str, payload: NoteUpdate, service: NoteService = Depends(notes)) -> NoteDetail:
    return note_detail(service.session, service.update(note_id, payload))


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: str, service: NoteService = Depends(notes)) -> None:
    service.delete(note_id)


@router.get("/dictionary/categories", response_model=list[str])
def categories(service: DictionaryService = Depends(dictionary)) -> list[str]:
    return service.categories()


@router.get("/dictionary", response_model=DictionaryPage)
def list_dictionary(
    q: str | None = None,
    category: str | None = None,
    tag_id: str | None = None,
    letter: str | None = None,
    sort: str = "term",
    limit: int = 100,
    offset: int = 0,
    service: DictionaryService = Depends(dictionary),
) -> DictionaryPage:
    rows, total = service.list_entries(
        q=q,
        category=category,
        tag_id=tag_id,
        letter=letter,
        sort=sort,
        limit=min(limit, 200),
        offset=max(offset, 0),
    )
    return DictionaryPage(items=[dictionary_summary(row) for row in rows], total=total)


@router.post("/dictionary", response_model=DictionaryDetail)
def create_entry(payload: DictionaryIn, service: DictionaryService = Depends(dictionary)) -> DictionaryDetail:
    entry = service.create(payload)
    return dictionary_detail(service.session, service, entry)


@router.get("/dictionary/{entry_id}", response_model=DictionaryDetail)
def get_entry(entry_id: str, service: DictionaryService = Depends(dictionary)) -> DictionaryDetail:
    return dictionary_detail(service.session, service, service.get(entry_id))


@router.patch("/dictionary/{entry_id}", response_model=DictionaryDetail)
def update_entry(
    entry_id: str,
    payload: DictionaryUpdate,
    service: DictionaryService = Depends(dictionary),
) -> DictionaryDetail:
    entry = service.update(entry_id, payload)
    return dictionary_detail(service.session, service, entry)


@router.delete("/dictionary/{entry_id}", status_code=204)
def delete_entry(entry_id: str, service: DictionaryService = Depends(dictionary)) -> None:
    service.delete(entry_id)


@router.get("/resources/{resource_id}/knowledge", response_model=ResourceKnowledge)
def resource_links(resource_id: str, db: Session = Depends(get_db)) -> ResourceKnowledge:
    return resource_knowledge(db, resource_id)
