"""Notes and dictionary entries.

Associations from a note live in note_links. A paper's connection to a concept
lives in relationships, which the later graph can read without a second copy.
Related terms stay in dictionary_relations, stored in one direction and read
from either side.
"""

from __future__ import annotations

import re

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session, selectinload

from app.errors import AppError
from app.models import (
    DictionaryAlias,
    DictionaryEntry,
    DictionaryRelation,
    DictionaryTag,
    Note,
    NoteLink,
    NoteTag,
    Project,
    Relationship,
    Resource,
    Tag,
)
from app.models.tables import utcnow
from app.schemas import (
    AliasOut,
    ConceptMention,
    ConceptResourceOut,
    DictionaryDetail,
    DictionaryIn,
    DictionarySummary,
    DictionaryUpdate,
    NoteDetail,
    NoteIn,
    NoteLinkOut,
    NoteSummary,
    NoteUpdate,
    RelatedTermOut,
    ResourceConceptLink,
    ResourceKnowledge,
    TagOut,
)
from app.services.indexing import drop_document, upsert_document
from app.textutil import normalize_text

NOTE_TYPES = {
    "general",
    "research",
    "summary",
    "reading",
    "explanation",
    "idea",
    "question",
    "meeting",
    "observation",
}
LINK_TYPES = {"resource", "dictionary_entry", "project", "note"}
FAMILIARITY = {"new": 0, "learning": 1, "familiar": 2, "mastered": 3}
FAMILIARITY_LABEL = {value: name for name, value in FAMILIARITY.items()}
_TYPE_SLUG = re.compile(r"^[a-z][a-z0-9_]{0,39}$")


class NoteService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_notes(
        self,
        *,
        q: str | None = None,
        note_type: str | None = None,
        tag_id: str | None = None,
        archived: bool = False,
        pinned: bool | None = None,
        sort: str = "modified",
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Note], int]:
        from app.services.search import matching_ids

        stmt = select(Note).options(selectinload(Note.links), selectinload(Note.tag_links).selectinload(NoteTag.tag))
        if q:
            ids = matching_ids(self.session, q, entity_type="note")
            if not ids:
                return [], 0
            stmt = stmt.where(Note.id.in_(ids))
        stmt = stmt.where(Note.archived == (1 if archived else 0))
        if note_type:
            stmt = stmt.where(Note.note_type == note_type)
        if tag_id:
            stmt = stmt.join(NoteTag).where(NoteTag.tag_id == tag_id)
        if pinned is not None:
            stmt = stmt.where(Note.pinned == (1 if pinned else 0))
        stmt = stmt.distinct()
        total = len(self.session.scalars(stmt).all())
        order = Note.created_at.desc() if sort == "created" else Note.updated_at.desc()
        rows = self.session.scalars(stmt.order_by(Note.pinned.desc(), order).limit(limit).offset(offset)).all()
        return list(rows), total

    def get(self, note_id: str) -> Note:
        note = self.session.scalar(
            select(Note)
            .where(Note.id == note_id)
            .options(selectinload(Note.links), selectinload(Note.tag_links).selectinload(NoteTag.tag))
        )
        if note is None:
            raise AppError("That note is not in the desk.", status_code=404, code="not_found")
        return note

    def create(self, payload: NoteIn) -> Note:
        note = Note(
            title=payload.title.strip(),
            body=payload.body or "",
            note_type=_note_type(payload.note_type),
            pinned=int(payload.pinned),
            archived=int(payload.archived),
        )
        self.session.add(note)
        self.session.flush()
        self._set_tags(note, payload.tag_ids)
        self._set_links(note, payload.links)
        self._index(note)
        self.session.commit()
        return self.get(note.id)

    def update(self, note_id: str, payload: NoteUpdate) -> Note:
        note = self.get(note_id)
        data = payload.model_dump(exclude_unset=True)
        if "title" in data and data["title"] is not None:
            note.title = data["title"].strip()
        if "body" in data and data["body"] is not None:
            note.body = data["body"]
        if "note_type" in data and data["note_type"] is not None:
            note.note_type = _note_type(data["note_type"])
        if "pinned" in data and data["pinned"] is not None:
            note.pinned = int(data["pinned"])
        if "archived" in data and data["archived"] is not None:
            note.archived = int(data["archived"])
        if "tag_ids" in data and data["tag_ids"] is not None:
            self._set_tags(note, data["tag_ids"])
        if "links" in data and data["links"] is not None:
            self._set_links(note, [item if hasattr(item, "target_type") else _link_from_dict(item) for item in data["links"]])
        note.updated_at = utcnow()
        self.session.flush()
        stored = self.get(note.id)
        self._index(stored)
        self.session.commit()
        return self.get(note.id)

    def delete(self, note_id: str) -> None:
        note = self.get(note_id)
        detach_target(self.session, "note", note.id)
        from app.services.graph import purge_relationships

        purge_relationships(self.session, "note", note.id)
        drop_document(self.session, "note", note.id)
        self.session.delete(note)
        self.session.commit()

    def _set_tags(self, note: Note, tag_ids: list[str]) -> None:
        note.tag_links.clear()
        self.session.flush()
        for tag_id in dict.fromkeys(tag_ids):
            tag = self.session.get(Tag, tag_id)
            if tag is None:
                raise AppError("One of the tags no longer exists.", status_code=400, code="unknown_tag")
            note.tag_links.append(NoteTag(tag=tag))

    def _set_links(self, note: Note, links: list) -> None:
        note.links.clear()
        self.session.flush()
        seen: set[tuple[str, str]] = set()
        for link in links:
            target_type = link.target_type
            target_id = link.target_id
            if target_type not in LINK_TYPES:
                raise AppError("That link type is not supported.", status_code=400, code="bad_link")
            if target_type == "note" and target_id == note.id:
                raise AppError("A note cannot link to itself.", status_code=400, code="bad_link")
            key = (target_type, target_id)
            if key in seen:
                continue
            seen.add(key)
            if resolve_title(self.session, target_type, target_id) is None:
                raise AppError("One of the linked records no longer exists.", status_code=400, code="missing_target")
            note.links.append(
                NoteLink(target_type=target_type, target_id=target_id, page_label=_blank(link.page_label))
            )

    def _index(self, note: Note) -> None:
        if note.archived:
            drop_document(self.session, "note", note.id)
            return
        tags = ", ".join(link.tag.name for link in note.tag_links if link.tag)
        linked = ", ".join(
            title
            for title in (resolve_title(self.session, link.target_type, link.target_id) for link in note.links)
            if title
        )
        body = "\n".join(part for part in (note.body or "", note.note_type, tags, linked) if part)
        upsert_document(self.session, "note", note.id, note.title or "Untitled note", body)


class DictionaryService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_entries(
        self,
        *,
        q: str | None = None,
        category: str | None = None,
        tag_id: str | None = None,
        letter: str | None = None,
        sort: str = "term",
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[DictionaryEntry], int]:
        from app.services.search import matching_ids

        stmt = select(DictionaryEntry).options(
            selectinload(DictionaryEntry.aliases),
            selectinload(DictionaryEntry.tag_links).selectinload(DictionaryTag.tag),
        )
        if q:
            ids = matching_ids(self.session, q, entity_type="dictionary")
            if not ids:
                return [], 0
            stmt = stmt.where(DictionaryEntry.id.in_(ids))
        if category:
            stmt = stmt.where(DictionaryEntry.category == category)
        if tag_id:
            stmt = stmt.join(DictionaryTag).where(DictionaryTag.tag_id == tag_id)
        if letter:
            stmt = stmt.where(DictionaryEntry.normalized_term.startswith(letter.lower()))
        stmt = stmt.distinct()
        total = len(self.session.scalars(stmt).all())
        order = {
            "modified": DictionaryEntry.updated_at.desc(),
            "created": DictionaryEntry.created_at.desc(),
            "term": DictionaryEntry.normalized_term.asc(),
        }.get(sort, DictionaryEntry.normalized_term.asc())
        rows = self.session.scalars(stmt.order_by(order).limit(limit).offset(offset)).all()
        return list(rows), total

    def categories(self) -> list[str]:
        values = self.session.scalars(
            select(DictionaryEntry.category).where(DictionaryEntry.category.is_not(None)).distinct()
        ).all()
        return sorted({value for value in values if value})

    def get(self, entry_id: str) -> DictionaryEntry:
        entry = self.session.scalar(
            select(DictionaryEntry)
            .where(DictionaryEntry.id == entry_id)
            .options(
                selectinload(DictionaryEntry.aliases),
                selectinload(DictionaryEntry.tag_links).selectinload(DictionaryTag.tag),
            )
        )
        if entry is None:
            raise AppError("That term is not in the dictionary.", status_code=404, code="not_found")
        return entry

    def create(self, payload: DictionaryIn) -> DictionaryEntry:
        normalized = normalize_text(payload.term)
        if not normalized:
            raise AppError("The term needs a name.", status_code=400, code="invalid")
        self._assert_term_free(normalized, None)
        entry = DictionaryEntry(
            term=payload.term.strip(),
            normalized_term=normalized,
            definition=payload.definition or "",
            explanation=_blank(payload.explanation),
            examples=_blank(payload.examples),
            category=_blank(payload.category),
            familiarity=familiarity_value(payload.familiarity),
            source=_blank(payload.source),
        )
        self.session.add(entry)
        self.session.flush()
        self._set_aliases(entry, payload.aliases)
        self._set_tags(entry, payload.tag_ids)
        self._set_related(entry, payload.related_ids)
        self._set_resources(entry, payload.resources)
        self._index(entry)
        self.session.commit()
        return self.get(entry.id)

    def update(self, entry_id: str, payload: DictionaryUpdate) -> DictionaryEntry:
        entry = self.get(entry_id)
        data = payload.model_dump(exclude_unset=True)
        if "term" in data and data["term"] is not None:
            normalized = normalize_text(data["term"])
            if not normalized:
                raise AppError("The term needs a name.", status_code=400, code="invalid")
            self._assert_term_free(normalized, entry.id)
            entry.term = data["term"].strip()
            entry.normalized_term = normalized
        for field in ("definition", "explanation", "examples", "category", "source"):
            if field in data:
                value = data[field]
                setattr(entry, field, value if field == "definition" else _blank(value))
                if field == "definition" and value is None:
                    entry.definition = ""
        if "familiarity" in data and data["familiarity"] is not None:
            entry.familiarity = familiarity_value(data["familiarity"])
        if "aliases" in data and data["aliases"] is not None:
            self._set_aliases(entry, [_alias_from_dict(item) for item in data["aliases"]])
        if "tag_ids" in data and data["tag_ids"] is not None:
            self._set_tags(entry, data["tag_ids"])
        if "related_ids" in data and data["related_ids"] is not None:
            self._set_related(entry, data["related_ids"])
        if "resources" in data and data["resources"] is not None:
            self._set_resources(entry, [_resource_from_dict(item) for item in data["resources"]])
        entry.updated_at = utcnow()
        self.session.flush()
        stored = self.get(entry.id)
        self._index(stored)
        self.session.commit()
        return self.get(entry.id)

    def delete(self, entry_id: str) -> None:
        entry = self.get(entry_id)
        detach_target(self.session, "dictionary_entry", entry.id)
        from app.services.graph import purge_relationships

        purge_relationships(self.session, "dictionary_entry", entry.id)
        self.session.execute(
            delete(DictionaryRelation).where(
                or_(
                    DictionaryRelation.entry_id == entry.id,
                    DictionaryRelation.related_entry_id == entry.id,
                )
            )
        )
        drop_document(self.session, "dictionary", entry.id)
        self.session.delete(entry)
        self.session.commit()

    def related_ids(self, entry_id: str) -> list[str]:
        rows = self.session.execute(
            select(DictionaryRelation.entry_id, DictionaryRelation.related_entry_id).where(
                or_(
                    DictionaryRelation.entry_id == entry_id,
                    DictionaryRelation.related_entry_id == entry_id,
                )
            )
        ).all()
        found: list[str] = []
        for left, right in rows:
            other = right if left == entry_id else left
            if other not in found:
                found.append(other)
        return found

    def resource_links(self, entry_id: str) -> list[Relationship]:
        return list(
            self.session.scalars(
                select(Relationship).where(
                    Relationship.target_type == "dictionary_entry",
                    Relationship.target_id == entry_id,
                    Relationship.source_type == "resource",
                )
            ).all()
        )

    def _assert_term_free(self, normalized: str, except_id: str | None) -> None:
        existing = self.session.scalar(
            select(DictionaryEntry).where(DictionaryEntry.normalized_term == normalized)
        )
        if existing is not None and existing.id != except_id:
            raise AppError("That term is already in the dictionary.", status_code=409, code="duplicate_term")
        alias = self.session.scalar(select(DictionaryAlias).where(DictionaryAlias.normalized == normalized))
        if alias is not None and alias.entry_id != except_id:
            raise AppError("That name is already used as another term or abbreviation.", status_code=409, code="duplicate_term")

    def _set_aliases(self, entry: DictionaryEntry, aliases: list) -> None:
        entry.aliases.clear()
        self.session.flush()
        seen: set[str] = set()
        for item in aliases:
            text = " ".join(item.alias.split())
            normalized = normalize_text(text)
            kind = item.kind if item.kind in {"alias", "abbreviation"} else "alias"
            if not normalized or normalized == entry.normalized_term or normalized in seen:
                continue
            seen.add(normalized)
            taken = self.session.scalar(select(DictionaryAlias).where(DictionaryAlias.normalized == normalized))
            if taken is not None and taken.entry_id != entry.id:
                raise AppError(f"“{text}” is already used by another term.", status_code=409, code="duplicate_term")
            other = self.session.scalar(select(DictionaryEntry).where(DictionaryEntry.normalized_term == normalized))
            if other is not None and other.id != entry.id:
                raise AppError(f"“{text}” is already a term.", status_code=409, code="duplicate_term")
            entry.aliases.append(DictionaryAlias(alias=text, normalized=normalized, kind=kind))

    def _set_tags(self, entry: DictionaryEntry, tag_ids: list[str]) -> None:
        entry.tag_links.clear()
        self.session.flush()
        for tag_id in dict.fromkeys(tag_ids):
            tag = self.session.get(Tag, tag_id)
            if tag is None:
                raise AppError("One of the tags no longer exists.", status_code=400, code="unknown_tag")
            entry.tag_links.append(DictionaryTag(tag=tag))

    def _set_related(self, entry: DictionaryEntry, related_ids: list[str]) -> None:
        self.session.execute(
            delete(DictionaryRelation).where(
                or_(
                    DictionaryRelation.entry_id == entry.id,
                    DictionaryRelation.related_entry_id == entry.id,
                )
            )
        )
        self.session.flush()
        for related_id in dict.fromkeys(related_ids):
            if related_id == entry.id:
                continue
            if self.session.get(DictionaryEntry, related_id) is None:
                raise AppError("One of the related terms no longer exists.", status_code=400, code="missing_target")
            self.session.add(DictionaryRelation(entry_id=entry.id, related_entry_id=related_id))

    def _set_resources(self, entry: DictionaryEntry, resources: list) -> None:
        self.session.execute(
            delete(Relationship).where(
                Relationship.target_type == "dictionary_entry",
                Relationship.target_id == entry.id,
                Relationship.source_type == "resource",
            )
        )
        self.session.flush()
        seen: set[str] = set()
        for item in resources:
            if item.resource_id in seen:
                continue
            seen.add(item.resource_id)
            if self.session.get(Resource, item.resource_id) is None:
                raise AppError("One of the papers no longer exists.", status_code=400, code="missing_target")
            relation = item.relation_type if item.relation_type in {"introduces", "discusses"} else "discusses"
            self.session.add(
                Relationship(
                    source_type="resource",
                    source_id=item.resource_id,
                    target_type="dictionary_entry",
                    target_id=entry.id,
                    relation_type=relation,
                )
            )

    def _index(self, entry: DictionaryEntry) -> None:
        aliases = ", ".join(alias.alias for alias in entry.aliases)
        tags = ", ".join(link.tag.name for link in entry.tag_links if link.tag)
        body = "\n".join(
            part
            for part in (
                entry.definition,
                entry.explanation or "",
                entry.examples or "",
                aliases,
                entry.category or "",
                tags,
                entry.source or "",
            )
            if part
        )
        upsert_document(self.session, "dictionary", entry.id, entry.term, body)


def resource_knowledge(session: Session, resource_id: str) -> ResourceKnowledge:
    if session.get(Resource, resource_id) is None:
        raise AppError("That resource is not in the library.", status_code=404, code="not_found")
    notes = notes_for_target(session, "resource", resource_id)
    concepts = list(
        session.scalars(
            select(Relationship).where(
                Relationship.source_type == "resource",
                Relationship.source_id == resource_id,
                Relationship.target_type == "dictionary_entry",
            )
        ).all()
    )
    mentions: list[ConceptMention] = []
    for concept in concepts:
        entry = session.get(DictionaryEntry, concept.target_id)
        if entry is None:
            continue
        mentions.append(ConceptMention(id=entry.id, term=entry.term, relation_type=concept.relation_type))
    return ResourceKnowledge(notes=[note_summary(note) for note in notes], concepts=mentions)


def note_summary(note: Note) -> NoteSummary:
    return NoteSummary(
        id=note.id,
        title=note.title,
        note_type=note.note_type,
        pinned=bool(note.pinned),
        archived=bool(note.archived),
        tags=[TagOut(id=link.tag.id, name=link.tag.name, color=link.tag.color) for link in note.tag_links if link.tag],
        created_at=note.created_at,
        updated_at=note.updated_at,
    )


def note_detail(session: Session, note: Note) -> NoteDetail:
    links: list[NoteLinkOut] = []
    for link in note.links:
        title = resolve_title(session, link.target_type, link.target_id)
        if title is None:
            continue
        links.append(
            NoteLinkOut(
                target_type=link.target_type,
                target_id=link.target_id,
                title=title,
                page_label=link.page_label,
            )
        )
    backlinks = [
        note_summary(item)
        for item in notes_for_target(session, "note", note.id)
        if item.id != note.id
    ]
    return NoteDetail(**note_summary(note).model_dump(), body=note.body or "", links=links, backlinks=backlinks)


def dictionary_summary(entry: DictionaryEntry) -> DictionarySummary:
    return DictionarySummary(
        id=entry.id,
        term=entry.term,
        definition=entry.definition or "",
        category=entry.category,
        familiarity=familiarity_name(entry.familiarity),
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


def dictionary_detail(session: Session, service: DictionaryService, entry: DictionaryEntry) -> DictionaryDetail:
    related = []
    for related_id in service.related_ids(entry.id):
        other = session.get(DictionaryEntry, related_id)
        if other is not None:
            related.append(RelatedTermOut(id=other.id, term=other.term))
    resources: list[ConceptResourceOut] = []
    for link in service.resource_links(entry.id):
        resource = session.get(Resource, link.source_id)
        if resource is None:
            continue
        resources.append(
            ConceptResourceOut(resource_id=resource.id, title=resource.title, relation_type=link.relation_type)
        )
    return DictionaryDetail(
        **dictionary_summary(entry).model_dump(),
        explanation=entry.explanation,
        examples=entry.examples,
        source=entry.source,
        aliases=[AliasOut(alias=item.alias, kind=item.kind) for item in entry.aliases],
        tags=[TagOut(id=link.tag.id, name=link.tag.name, color=link.tag.color) for link in entry.tag_links if link.tag],
        related=related,
        resources=resources,
        notes=[note_summary(note) for note in notes_for_target(session, "dictionary_entry", entry.id)],
    )


def notes_for_target(session: Session, target_type: str, target_id: str) -> list[Note]:
    note_ids = session.scalars(
        select(NoteLink.note_id).where(NoteLink.target_type == target_type, NoteLink.target_id == target_id)
    ).all()
    if not note_ids:
        return []
    return list(
        session.scalars(
            select(Note)
            .where(Note.id.in_(note_ids), Note.archived == 0)
            .options(selectinload(Note.tag_links).selectinload(NoteTag.tag), selectinload(Note.links))
            .order_by(Note.updated_at.desc())
        ).all()
    )


def detach_target(session: Session, target_type: str, target_id: str) -> None:
    session.execute(delete(NoteLink).where(NoteLink.target_type == target_type, NoteLink.target_id == target_id))


def resolve_title(session: Session, target_type: str, target_id: str) -> str | None:
    if target_type == "resource":
        row = session.get(Resource, target_id)
        return row.title if row else None
    if target_type == "project":
        row = session.get(Project, target_id)
        return row.name if row else None
    if target_type == "dictionary_entry":
        row = session.get(DictionaryEntry, target_id)
        return row.term if row else None
    if target_type == "note":
        row = session.get(Note, target_id)
        return row.title if row else None
    return None


def familiarity_value(value: int | str) -> int:
    if isinstance(value, int):
        if value not in FAMILIARITY_LABEL:
            raise AppError("Familiarity must be new, learning, familiar, or mastered.", status_code=400, code="invalid")
        return value
    if value not in FAMILIARITY:
        raise AppError("Familiarity must be new, learning, familiar, or mastered.", status_code=400, code="invalid")
    return FAMILIARITY[value]


def familiarity_name(value: int) -> str:
    return FAMILIARITY_LABEL.get(value, "new")


def _note_type(value: str) -> str:
    cleaned = value.strip().lower().replace(" ", "_").replace("-", "_")
    if cleaned in NOTE_TYPES or _TYPE_SLUG.match(cleaned):
        return cleaned
    raise AppError("That note type is not recognized.", status_code=400, code="invalid")


def _blank(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _link_from_dict(item: dict):
    from app.schemas import NoteLinkIn

    return NoteLinkIn.model_validate(item)


def _alias_from_dict(item):
    from app.schemas import AliasIn

    if hasattr(item, "alias"):
        return item
    return AliasIn.model_validate(item)


def _resource_from_dict(item):
    if isinstance(item, ResourceConceptLink):
        return item
    return ResourceConceptLink.model_validate(item)
