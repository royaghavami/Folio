from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

ReadingStatus = Literal["to_read", "reading", "read", "reference_only", "archived"]
Priority = Literal["low", "normal", "high"]
ResourceType = Literal[
    "paper",
    "book",
    "book_chapter",
    "journal_article",
    "conference_paper",
    "technical_report",
    "website",
    "documentation",
    "video",
    "other",
]
ProjectStatus = Literal["active", "paused", "completed"]
TRACKED_FIELDS = (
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
)


class AuthorIn(BaseModel):
    name: str = Field(min_length=1, max_length=300)


class Draft(BaseModel):
    type: ResourceType = "paper"
    title: str = ""
    year: int | None = None
    citation_count: int | None = Field(default=None, ge=0)
    abstract: str | None = None
    doi: str | None = None
    url: str | None = None
    publisher: str | None = None
    venue: str | None = None
    authors: list[str] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)

    @field_validator("year")
    @classmethod
    def _year(cls, value: int | None) -> int | None:
        if value is not None and not 1000 <= value <= 2200:
            raise ValueError("Year is out of range")
        return value


class ResourceCreate(Draft):
    title: str = Field(min_length=1, max_length=1000)
    reading_status: ReadingStatus = "to_read"
    priority: Priority | None = None
    rating: int | None = Field(default=None, ge=1, le=5)
    personal_notes: str | None = None
    reading_progress: int = Field(default=0, ge=0, le=100)
    key_takeaways: str | None = None
    open_questions: str | None = None
    findings: str | None = None
    limitations: str | None = None
    tag_ids: list[str] = Field(default_factory=list)
    collection_ids: list[str] = Field(default_factory=list)
    project_ids: list[str] = Field(default_factory=list)
    field_origins: dict[str, str] = Field(default_factory=dict)
    metadata_source: str | None = None
    attachment_token: str | None = None
    external_path: str | None = None


class ResourceUpdate(BaseModel):
    type: ResourceType | None = None
    title: str | None = Field(default=None, min_length=1, max_length=1000)
    year: int | None = None
    citation_count: int | None = Field(default=None, ge=0)
    abstract: str | None = None
    doi: str | None = None
    url: str | None = None
    publisher: str | None = None
    venue: str | None = None
    authors: list[str] | None = None
    keywords: list[str] | None = None
    reading_status: ReadingStatus | None = None
    priority: Priority | None = None
    rating: int | None = Field(default=None, ge=1, le=5)
    personal_notes: str | None = None
    reading_progress: int | None = Field(default=None, ge=0, le=100)
    key_takeaways: str | None = None
    open_questions: str | None = None
    findings: str | None = None
    limitations: str | None = None
    tag_ids: list[str] | None = None

    @field_validator("year")
    @classmethod
    def _year(cls, value: int | None) -> int | None:
        if value is not None and not 1000 <= value <= 2200:
            raise ValueError("Year is out of range")
        return value


class TagOut(BaseModel):
    id: str
    name: str
    color: str | None = None


class AttachmentOut(BaseModel):
    id: str
    kind: str
    storage_mode: str
    filename: str
    mime_type: str | None = None
    byte_size: int | None = None
    sha256: str | None = None
    external_path: str | None = None
    available: bool
    created_at: datetime


class MembershipOut(BaseModel):
    id: str
    name: str


class ResourceSummary(BaseModel):
    id: str
    type: str
    title: str
    year: int | None = None
    venue: str | None = None
    doi: str | None = None
    authors: list[str]
    reading_status: str
    priority: str | None = None
    rating: int | None = None
    reading_progress: int
    date_added: datetime
    date_modified: datetime
    last_accessed_at: datetime | None = None
    tags: list[TagOut]


class ResourceDetail(ResourceSummary):
    abstract: str | None = None
    url: str | None = None
    publisher: str | None = None
    personal_notes: str | None = None
    key_takeaways: str | None = None
    open_questions: str | None = None
    findings: str | None = None
    limitations: str | None = None
    citation_count: int | None = None
    keywords: list[str]
    field_origins: dict[str, str]
    attachments: list[AttachmentOut]
    collections: list[MembershipOut]
    projects: list[MembershipOut]


class ResourcePage(BaseModel):
    items: list[ResourceSummary]
    total: int


class RelatedItem(BaseModel):
    resource: ResourceSummary
    reasons: list[str]


class DuplicateHit(BaseModel):
    id: str
    title: str
    year: int | None = None
    doi: str | None = None
    reason: str


class MetadataPreview(BaseModel):
    draft: Draft
    field_origins: dict[str, str]
    providers: list[str]
    warnings: list[str]
    duplicates: list[DuplicateHit]
    attachment_token: str | None = None
    external_path: str | None = None
    sha256: str | None = None


class LookupRequest(BaseModel):
    doi: str | None = None
    url: str | None = None


class DuplicateQuery(BaseModel):
    doi: str | None = None
    title: str | None = None
    year: int | None = None
    sha256: str | None = None
    exclude_id: str | None = None


class FieldDiff(BaseModel):
    field: str
    label: str
    current: str
    proposed: str
    source: str
    locked: bool


class RefreshPreview(BaseModel):
    diffs: list[FieldDiff]
    draft: Draft
    field_origins: dict[str, str]
    providers: list[str]
    warnings: list[str]


class ApplyMetadata(BaseModel):
    fields: list[str]
    draft: Draft
    field_origins: dict[str, str]


class CollectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    parent_id: str | None = None


class CollectionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    parent_id: str | None = None


class CollectionOut(BaseModel):
    id: str
    name: str
    description: str | None = None
    parent_id: str | None = None
    position: int
    resource_ids: list[str]


class ReorderCollections(BaseModel):
    parent_id: str | None = None
    ordered_ids: list[str]


class MembershipChange(BaseModel):
    resource_id: str
    to_collection_id: str
    from_collection_id: str | None = None
    mode: Literal["add", "move"] = "add"


class TagIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    color: str | None = None


class TagListItem(TagOut):
    resource_count: int


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    status: ProjectStatus = "active"


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    status: ProjectStatus | None = None


class ProjectOut(BaseModel):
    id: str
    name: str
    description: str | None = None
    status: str
    resource_ids: list[str]
    created_at: datetime
    updated_at: datetime


class PathRequest(BaseModel):
    path: str


class PickedPath(BaseModel):
    path: str | None = None


class RegisterPath(BaseModel):
    path: str
    resource_id: str


class RelinkRequest(BaseModel):
    path: str


class SearchHit(BaseModel):
    entity_type: str
    entity_id: str
    title: str
    snippet: str
    reading_status: str | None = None
    year: int | None = None
    resource_type: str | None = None


class SearchResponse(BaseModel):
    query: str
    items: list[SearchHit]


class DashboardProgress(BaseModel):
    reading_count: int
    mean_progress: int
    finished: int
    queue: int


class DashboardCounts(BaseModel):
    resources: int
    to_read: int
    reading: int
    read: int
    collections: int
    tags: int
    projects: int


class DashboardOut(BaseModel):
    counts: DashboardCounts
    progress: DashboardProgress
    to_read: list[ResourceSummary]
    reading: list[ResourceSummary]
    recent: list[ResourceSummary]
    recent_accessed: list[ResourceSummary]
    projects: list[ProjectOut]


class BackupOut(BaseModel):
    filename: str
    created_at: datetime
    byte_size: int


class HealthOut(BaseModel):
    status: str
    database: str
    storage: str
    library_roots: list[str]


NoteType = Literal[
    "general",
    "research",
    "summary",
    "reading",
    "explanation",
    "idea",
    "question",
    "meeting",
    "observation",
]
FamiliarityName = Literal["new", "learning", "familiar", "mastered"]
ConceptRelation = Literal["introduces", "discusses"]


class NoteLinkIn(BaseModel):
    target_type: Literal["resource", "dictionary_entry", "project", "note"]
    target_id: str
    page_label: str | None = None


class NoteLinkOut(BaseModel):
    target_type: str
    target_id: str
    title: str
    page_label: str | None = None


class NoteIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    body: str = ""
    note_type: str = "general"
    pinned: bool = False
    archived: bool = False
    tag_ids: list[str] = Field(default_factory=list)
    links: list[NoteLinkIn] = Field(default_factory=list)


class NoteUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    body: str | None = None
    note_type: str | None = None
    pinned: bool | None = None
    archived: bool | None = None
    tag_ids: list[str] | None = None
    links: list[NoteLinkIn] | None = None


class NoteSummary(BaseModel):
    id: str
    title: str
    note_type: str
    pinned: bool
    archived: bool
    tags: list[TagOut]
    created_at: datetime
    updated_at: datetime


class NoteDetail(NoteSummary):
    body: str
    links: list[NoteLinkOut]
    backlinks: list[NoteSummary]


class NotePage(BaseModel):
    items: list[NoteSummary]
    total: int


class AliasIn(BaseModel):
    alias: str = Field(min_length=1, max_length=200)
    kind: Literal["alias", "abbreviation"] = "alias"


class AliasOut(BaseModel):
    alias: str
    kind: str


class ResourceConceptLink(BaseModel):
    resource_id: str
    relation_type: ConceptRelation = "discusses"


class ConceptResourceOut(BaseModel):
    resource_id: str
    title: str
    relation_type: str


class RelatedTermOut(BaseModel):
    id: str
    term: str


class DictionaryIn(BaseModel):
    term: str = Field(min_length=1, max_length=200)
    definition: str = ""
    explanation: str | None = None
    examples: str | None = None
    category: str | None = None
    familiarity: int | FamiliarityName = "new"
    source: str | None = None
    aliases: list[AliasIn] = Field(default_factory=list)
    tag_ids: list[str] = Field(default_factory=list)
    related_ids: list[str] = Field(default_factory=list)
    resources: list[ResourceConceptLink] = Field(default_factory=list)


class DictionaryUpdate(BaseModel):
    term: str | None = Field(default=None, min_length=1, max_length=200)
    definition: str | None = None
    explanation: str | None = None
    examples: str | None = None
    category: str | None = None
    familiarity: int | FamiliarityName | None = None
    source: str | None = None
    aliases: list[AliasIn] | None = None
    tag_ids: list[str] | None = None
    related_ids: list[str] | None = None
    resources: list[ResourceConceptLink] | None = None


class DictionarySummary(BaseModel):
    id: str
    term: str
    definition: str
    category: str | None = None
    familiarity: str
    created_at: datetime
    updated_at: datetime


class DictionaryDetail(DictionarySummary):
    explanation: str | None = None
    examples: str | None = None
    source: str | None = None
    aliases: list[AliasOut]
    tags: list[TagOut]
    related: list[RelatedTermOut]
    resources: list[ConceptResourceOut]
    notes: list[NoteSummary]


class DictionaryPage(BaseModel):
    items: list[DictionarySummary]
    total: int


class ConceptMention(BaseModel):
    id: str
    term: str
    relation_type: str


class ResourceKnowledge(BaseModel):
    notes: list[NoteSummary]
    concepts: list[ConceptMention]


class GraphNode(BaseModel):
    id: str
    entity_type: str
    entity_id: str
    title: str
    href: str
    subtitle: str | None = None
    year: int | None = None
    citation_count: int | None = None
    citation_known: bool = False
    year_known: bool = False
    size: float
    opacity: float
    shape: str


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    source_title: str
    target_title: str
    relation_type: str
    label: str
    description: str | None = None
    reference: str | None = None
    directed: bool
    created_at: datetime | None = None
    editable: bool


class GraphOut(BaseModel):
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    truncated: bool = False


class GraphEdgeIn(BaseModel):
    source_type: Literal["resource", "note", "dictionary_entry", "project"]
    source_id: str
    target_type: Literal["resource", "note", "dictionary_entry", "project"]
    target_id: str
    relation_type: str
    description: str | None = None
    reference: str | None = None


class GraphEdgeUpdate(BaseModel):
    description: str | None = None
    reference: str | None = None
