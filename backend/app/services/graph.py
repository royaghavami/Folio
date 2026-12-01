"""Knowledge graph read and write model.

Edges stay in the table that already owns them. Note links, term relations,
and project membership are not copied into ``relationships``. That table holds
citations, paper-to-paper relations, paper-to-term links, and project links
to notes or terms. A missing citation count stays null. It is not stored as zero.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import and_, delete, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import (
    CollectionResource,
    DictionaryEntry,
    DictionaryRelation,
    Note,
    NoteLink,
    Project,
    ProjectResource,
    Relationship,
    Resource,
)
from app.schemas import GraphEdge, GraphEdgeIn, GraphEdgeUpdate, GraphNode, GraphOut

NODE_TYPES = ("resource", "note", "dictionary_entry", "project")
RELATION_LABELS = {
    "cites": "Cites",
    "related": "Related",
    "references": "References",
    "explains": "Explains",
    "introduces": "Introduces",
    "discusses": "Discusses",
    "contains": "Contains",
}
DIRECTED = {"cites", "references", "explains", "introduces", "discusses", "contains"}
PAPER_SIZE_MIN = 34.0
PAPER_SIZE_MAX = 78.0
PAPER_SIZE_NEUTRAL = 52.0
CITATION_CAP = 20000
RECENCY_YEARS = 25
OPACITY_MIN = 0.4
OPACITY_MAX = 1.0
OPACITY_NEUTRAL = 0.72
OTHER_SIZE = 42.0
NODE_CAP = 500


@dataclass
class _RawNode:
    entity_type: str
    entity_id: str
    title: str
    subtitle: str | None
    year: int | None
    citation_count: int | None
    tag_ids: set[str]


@dataclass
class _RawEdge:
    id: str
    source_type: str
    source_id: str
    target_type: str
    target_id: str
    relation_type: str
    description: str | None
    reference: str | None
    created_at: datetime | None
    editable: bool

    @property
    def source(self) -> str:
        return node_key(self.source_type, self.source_id)

    @property
    def target(self) -> str:
        return node_key(self.target_type, self.target_id)


def node_key(entity_type: str, entity_id: str) -> str:
    return f"{entity_type}:{entity_id}"


def paper_visual(year: int | None, citation_count: int | None, now_year: int) -> tuple[float, float, bool, bool]:
    if citation_count is None:
        size = PAPER_SIZE_NEUTRAL
        citation_known = False
    else:
        citation_known = True
        span = math.log1p(min(citation_count, CITATION_CAP)) / math.log1p(CITATION_CAP)
        size = PAPER_SIZE_MIN + span * (PAPER_SIZE_MAX - PAPER_SIZE_MIN)
    if year is None:
        return size, OPACITY_NEUTRAL, citation_known, False
    age = min(RECENCY_YEARS, max(0, now_year - year))
    opacity = OPACITY_MAX - (age / RECENCY_YEARS) * (OPACITY_MAX - OPACITY_MIN)
    return size, opacity, citation_known, True


def purge_relationships(session: Session, entity_type: str, entity_id: str) -> None:
    session.execute(
        delete(Relationship).where(
            or_(
                and_(Relationship.source_type == entity_type, Relationship.source_id == entity_id),
                and_(Relationship.target_type == entity_type, Relationship.target_id == entity_id),
            )
        )
    )


class GraphService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def graph(
        self,
        *,
        node_types: set[str] | None = None,
        relation_types: set[str] | None = None,
        collection_id: str | None = None,
        project_id: str | None = None,
        tag_id: str | None = None,
        year_from: int | None = None,
        year_to: int | None = None,
        focus_type: str | None = None,
        focus_id: str | None = None,
        depth: int | None = None,
        q: str | None = None,
    ) -> GraphOut:
        nodes = self._nodes()
        edges = self._edges()
        allowed_nodes = node_types or set(NODE_TYPES)
        allowed_edges = relation_types
        visible = set(nodes)
        paper_limits = collection_id or project_id or year_from is not None or year_to is not None
        if paper_limits or tag_id:
            visible = self._constrained(nodes, edges, visible, collection_id, project_id, tag_id, year_from, year_to)
        if q and q.strip():
            needle = q.strip().casefold()
            matches = {key for key in visible if needle in nodes[key].title.casefold()}
            visible = _expand(matches, edges, 1) & visible
        if focus_type and focus_id:
            focus = node_key(focus_type, focus_id)
            steps = 1 if depth is None else max(0, min(depth, 4))
            if focus in nodes:
                visible &= _expand({focus}, edges, steps)
        visible = {key for key in visible if nodes[key].entity_type in allowed_nodes}
        kept_edges = [
            edge
            for edge in edges
            if edge.source in visible
            and edge.target in visible
            and (allowed_edges is None or edge.relation_type in allowed_edges)
        ]
        chosen = {key for key in visible if key in nodes and nodes[key].entity_type in allowed_nodes}
        truncated = len(chosen) > NODE_CAP
        if truncated:
            chosen = set(list(chosen)[:NODE_CAP])
            kept_edges = [edge for edge in kept_edges if edge.source in chosen and edge.target in chosen]
        now_year = datetime.now(timezone.utc).year
        return GraphOut(
            nodes=[self._public_node(nodes[key], now_year) for key in chosen],
            edges=[self._public_edge(edge, nodes) for edge in kept_edges],
            truncated=truncated,
        )

    def create_edge(self, payload: GraphEdgeIn) -> GraphEdge:
        self._validate_pair(payload)
        description = _blank(payload.description)
        reference = _blank(payload.reference)
        try:
            kind = _storage(payload.source_type, payload.target_type, payload.relation_type)
            if kind == "note_link":
                self._insert_note_link(payload, description)
            elif kind == "dictionary":
                self._insert_term_relation(payload)
            elif kind == "project_resource":
                self._insert_membership(payload)
            else:
                self._insert_relationship(payload, description, reference)
            self.session.commit()
        except IntegrityError as exc:
            self.session.rollback()
            raise AppError("That relationship already exists.", status_code=409, code="duplicate_relationship") from exc
        graph = self.graph(focus_type=payload.source_type, focus_id=payload.source_id, depth=1)
        for edge in graph.edges:
            if (
                edge.source == node_key(payload.source_type, payload.source_id)
                and edge.target == node_key(payload.target_type, payload.target_id)
                and edge.relation_type == payload.relation_type
            ):
                return edge
        raise AppError("The relationship was saved but could not be read back.", status_code=500, code="internal")

    def update_edge(self, edge_id: str, payload: GraphEdgeUpdate) -> GraphEdge:
        data = payload.model_dump(exclude_unset=True)
        edge = self._find_raw(edge_id)
        if edge is None:
            raise AppError("That relationship is not in the graph.", status_code=404, code="not_found")
        if not edge.editable and ("description" in data or "reference" in data):
            raise AppError("This relationship has no description to edit. You can still remove it.", status_code=400, code="not_editable")
        if edge.id.startswith("link/"):
            link = self.session.get(NoteLink, edge.id.split("/", 1)[1])
            if link is None:
                raise AppError("That relationship is not in the graph.", status_code=404, code="not_found")
            if "description" in data:
                link.page_label = _short(data["description"])
        elif edge.id.startswith("rel/"):
            row = self.session.get(Relationship, edge.id.split("/", 1)[1])
            if row is None:
                raise AppError("That relationship is not in the graph.", status_code=404, code="not_found")
            if "description" in data:
                row.note = _blank(data["description"])
            if "reference" in data:
                row.reference = _blank(data["reference"])
        else:
            raise AppError("This relationship has no description to edit. You can still remove it.", status_code=400, code="not_editable")
        self.session.commit()
        found = self._find_raw(edge_id)
        if found is None:
            raise AppError("That relationship is not in the graph.", status_code=404, code="not_found")
        nodes = self._nodes()
        return self._public_edge(found, nodes)

    def delete_edge(self, edge_id: str) -> None:
        edge = self._find_raw(edge_id)
        if edge is None:
            raise AppError("That relationship is not in the graph.", status_code=404, code="not_found")
        if edge.id.startswith("rel/"):
            row = self.session.get(Relationship, edge.id.split("/", 1)[1])
            if row is not None:
                self.session.delete(row)
        elif edge.id.startswith("link/"):
            row = self.session.get(NoteLink, edge.id.split("/", 1)[1])
            if row is not None:
                self.session.delete(row)
        elif edge.id.startswith("dict/"):
            _, left, right = edge.id.split("/")
            relation = self.session.get(DictionaryRelation, {"entry_id": left, "related_entry_id": right})
            if relation is None:
                relation = self.session.get(DictionaryRelation, {"entry_id": right, "related_entry_id": left})
            if relation is not None:
                self.session.delete(relation)
        elif edge.id.startswith("proj/"):
            _, project_id, resource_id = edge.id.split("/")
            membership = self.session.get(ProjectResource, {"project_id": project_id, "resource_id": resource_id})
            if membership is not None:
                self.session.delete(membership)
        self.session.commit()

    def _constrained(self, nodes, edges, visible, collection_id, project_id, tag_id, year_from, year_to):
        papers = {key for key, node in nodes.items() if node.entity_type == "resource"}
        if collection_id:
            member_ids = set(
                self.session.scalars(
                    select(CollectionResource.resource_id).where(CollectionResource.collection_id == collection_id)
                ).all()
            )
            papers = {key for key in papers if nodes[key].entity_id in member_ids}
        if project_id:
            member_ids = set(
                self.session.scalars(
                    select(ProjectResource.resource_id).where(ProjectResource.project_id == project_id)
                ).all()
            )
            papers = {key for key in papers if nodes[key].entity_id in member_ids}
        if year_from is not None or year_to is not None:
            papers = {
                key
                for key in papers
                if nodes[key].year is not None
                and (year_from is None or nodes[key].year >= year_from)
                and (year_to is None or nodes[key].year <= year_to)
            }
        if tag_id:
            papers = {key for key in papers if tag_id in nodes[key].tag_ids}
            tagged = {key for key, node in nodes.items() if tag_id in node.tag_ids}
        else:
            tagged = set()
        paper_limits = bool(collection_id or project_id or year_from is not None or year_to is not None)
        if paper_limits:
            seed = _expand(papers | tagged, edges, 1)
            if project_id:
                seed.add(node_key("project", project_id))
        elif tag_id:
            seed = tagged
        else:
            seed = set(nodes)
        return visible & seed & set(nodes)

    def _nodes(self) -> dict[str, _RawNode]:
        found: dict[str, _RawNode] = {}
        resources = self.session.scalars(select(Resource)).all()
        for resource in resources:
            found[node_key("resource", resource.id)] = _RawNode(
                "resource",
                resource.id,
                resource.title,
                resource.venue,
                resource.year,
                resource.citation_count,
                {link.tag_id for link in resource.tag_links},
            )
        for note in self.session.scalars(select(Note)).all():
            found[node_key("note", note.id)] = _RawNode(
                "note", note.id, note.title or "Untitled note", note.note_type, None, None, {link.tag_id for link in note.tag_links}
            )
        for entry in self.session.scalars(select(DictionaryEntry)).all():
            found[node_key("dictionary_entry", entry.id)] = _RawNode(
                "dictionary_entry",
                entry.id,
                entry.term,
                entry.category,
                None,
                None,
                {link.tag_id for link in entry.tag_links},
            )
        for project in self.session.scalars(select(Project)).all():
            found[node_key("project", project.id)] = _RawNode(
                "project", project.id, project.name, project.status, None, None, set()
            )
        return found

    def _edges(self) -> list[_RawEdge]:
        rows: list[_RawEdge] = []
        for row in self.session.scalars(select(Relationship)).all():
            rows.append(
                _RawEdge(
                    f"rel/{row.id}",
                    row.source_type,
                    row.source_id,
                    row.target_type,
                    row.target_id,
                    row.relation_type,
                    row.note,
                    row.reference,
                    row.created_at,
                    True,
                )
            )
        for link in self.session.scalars(select(NoteLink)).all():
            relation = "explains" if link.target_type == "dictionary_entry" else "references"
            rows.append(
                _RawEdge(
                    f"link/{link.id}",
                    "note",
                    link.note_id,
                    link.target_type,
                    link.target_id,
                    relation,
                    link.page_label,
                    None,
                    link.created_at,
                    True,
                )
            )
        for relation in self.session.scalars(select(DictionaryRelation)).all():
            rows.append(
                _RawEdge(
                    f"dict/{relation.entry_id}/{relation.related_entry_id}",
                    "dictionary_entry",
                    relation.entry_id,
                    "dictionary_entry",
                    relation.related_entry_id,
                    "related",
                    None,
                    None,
                    None,
                    False,
                )
            )
        for membership in self.session.scalars(select(ProjectResource)).all():
            rows.append(
                _RawEdge(
                    f"proj/{membership.project_id}/{membership.resource_id}",
                    "project",
                    membership.project_id,
                    "resource",
                    membership.resource_id,
                    "contains",
                    None,
                    None,
                    membership.added_at,
                    False,
                )
            )
        return rows

    def _public_node(self, node: _RawNode, now_year: int) -> GraphNode:
        if node.entity_type == "resource":
            size, opacity, citation_known, year_known = paper_visual(node.year, node.citation_count, now_year)
            shape = "circle"
        else:
            size, opacity, citation_known, year_known = OTHER_SIZE, 1.0, False, False
            shape = {"note": "rounded", "dictionary_entry": "diamond", "project": "square"}.get(node.entity_type, "rounded")
        return GraphNode(
            id=node_key(node.entity_type, node.entity_id),
            entity_type=node.entity_type,
            entity_id=node.entity_id,
            title=node.title,
            href=_href(node.entity_type, node.entity_id),
            subtitle=node.subtitle,
            year=node.year,
            citation_count=node.citation_count,
            citation_known=citation_known,
            year_known=year_known,
            size=round(size, 1),
            opacity=round(opacity, 3),
            shape=shape,
        )

    def _public_edge(self, edge: _RawEdge, nodes: dict[str, _RawNode]) -> GraphEdge:
        return GraphEdge(
            id=edge.id,
            source=edge.source,
            target=edge.target,
            source_title=nodes[edge.source].title if edge.source in nodes else "Missing record",
            target_title=nodes[edge.target].title if edge.target in nodes else "Missing record",
            relation_type=edge.relation_type,
            label=RELATION_LABELS.get(edge.relation_type, edge.relation_type),
            description=edge.description,
            reference=edge.reference,
            directed=edge.relation_type in DIRECTED,
            created_at=edge.created_at,
            editable=edge.editable and edge.id.startswith(("rel/", "link/")),
        )

    def _find_raw(self, edge_id: str) -> _RawEdge | None:
        for edge in self._edges():
            if edge.id == edge_id:
                return edge
        return None

    def _validate_pair(self, payload: GraphEdgeIn) -> None:
        if payload.source_type == payload.target_type and payload.source_id == payload.target_id:
            raise AppError("A record cannot link to itself.", status_code=400, code="bad_link")
        if payload.relation_type not in RELATION_LABELS:
            raise AppError("That relationship type is not supported.", status_code=400, code="bad_link")
        _storage(payload.source_type, payload.target_type, payload.relation_type)
        if self._title(payload.source_type, payload.source_id) is None or self._title(payload.target_type, payload.target_id) is None:
            raise AppError("One of those records is not in the library.", status_code=404, code="not_found")

    def _title(self, entity_type: str, entity_id: str) -> str | None:
        model = {"resource": Resource, "note": Note, "dictionary_entry": DictionaryEntry, "project": Project}.get(entity_type)
        if model is None:
            return None
        row = self.session.get(model, entity_id)
        if row is None:
            return None
        return getattr(row, "title", None) or getattr(row, "term", None) or getattr(row, "name", None)

    def _insert_note_link(self, payload: GraphEdgeIn, description: str | None) -> None:
        if payload.source_type != "note":
            raise AppError("That relationship has to start from a note.", status_code=400, code="bad_link")
        exists = self.session.scalar(
            select(NoteLink.id).where(
                NoteLink.note_id == payload.source_id,
                NoteLink.target_type == payload.target_type,
                NoteLink.target_id == payload.target_id,
            )
        )
        if exists:
            raise AppError("That relationship already exists.", status_code=409, code="duplicate_relationship")
        self.session.add(
            NoteLink(
                note_id=payload.source_id,
                target_type=payload.target_type,
                target_id=payload.target_id,
                page_label=_short(description),
            )
        )
        self.session.flush()

    def _insert_term_relation(self, payload: GraphEdgeIn) -> None:
        exists = self.session.scalar(
            select(DictionaryRelation.entry_id).where(
                or_(
                    and_(
                        DictionaryRelation.entry_id == payload.source_id,
                        DictionaryRelation.related_entry_id == payload.target_id,
                    ),
                    and_(
                        DictionaryRelation.entry_id == payload.target_id,
                        DictionaryRelation.related_entry_id == payload.source_id,
                    ),
                )
            )
        )
        if exists:
            raise AppError("That relationship already exists.", status_code=409, code="duplicate_relationship")
        self.session.add(DictionaryRelation(entry_id=payload.source_id, related_entry_id=payload.target_id))
        self.session.flush()

    def _insert_membership(self, payload: GraphEdgeIn) -> None:
        if self.session.get(ProjectResource, {"project_id": payload.source_id, "resource_id": payload.target_id}):
            raise AppError("That relationship already exists.", status_code=409, code="duplicate_relationship")
        self.session.add(ProjectResource(project_id=payload.source_id, resource_id=payload.target_id))
        self.session.flush()

    def _insert_relationship(self, payload: GraphEdgeIn, description: str | None, reference: str | None) -> None:
        self.session.add(
            Relationship(
                source_type=payload.source_type,
                source_id=payload.source_id,
                target_type=payload.target_type,
                target_id=payload.target_id,
                relation_type=payload.relation_type,
                note=description,
                reference=reference,
            )
        )
        self.session.flush()


def _storage(source_type: str, target_type: str, relation_type: str) -> str:
    pair = (source_type, target_type, relation_type)
    table = {
        ("resource", "resource", "cites"): "relationship",
        ("resource", "resource", "related"): "relationship",
        ("resource", "dictionary_entry", "introduces"): "relationship",
        ("resource", "dictionary_entry", "discusses"): "relationship",
        ("note", "resource", "references"): "note_link",
        ("note", "note", "references"): "note_link",
        ("note", "dictionary_entry", "explains"): "note_link",
        ("note", "project", "references"): "note_link",
        ("dictionary_entry", "dictionary_entry", "related"): "dictionary",
        ("project", "resource", "contains"): "project_resource",
        ("project", "note", "contains"): "relationship",
        ("project", "dictionary_entry", "contains"): "relationship",
    }.get(pair)
    if table is None:
        raise AppError("That relationship does not fit these two records.", status_code=400, code="bad_link")
    return table


def _expand(seeds: set[str], edges: list[_RawEdge], depth: int) -> set[str]:
    seen = set(seeds)
    frontier = set(seeds)
    for _ in range(depth):
        nxt: set[str] = set()
        for edge in edges:
            if edge.source in frontier:
                nxt.add(edge.target)
            if edge.target in frontier:
                nxt.add(edge.source)
        frontier = nxt - seen
        seen |= nxt
    return seen


def _href(entity_type: str, entity_id: str) -> str:
    if entity_type == "note":
        return f"/notes/{entity_id}"
    if entity_type == "dictionary_entry":
        return f"/dictionary/{entity_id}"
    if entity_type == "project":
        return "/projects"
    return f"/library/{entity_id}"


def _blank(value: str | None) -> str | None:
    if value is None:
        return None
    text = value.strip()
    return text or None


def _short(value: str | None) -> str | None:
    text = _blank(value)
    if text is None:
        return None
    return text[:80]
