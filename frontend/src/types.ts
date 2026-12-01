export const READING_STATUSES = [
  { value: "to_read", label: "To read" },
  { value: "reading", label: "Reading" },
  { value: "read", label: "Read" },
  { value: "reference_only", label: "Reference" },
  { value: "archived", label: "Archived" },
] as const

export const NOTE_TYPES = [
  { value: "general", label: "General" },
  { value: "research", label: "Research" },
  { value: "summary", label: "Paper summary" },
  { value: "reading", label: "Reading" },
  { value: "explanation", label: "Explanation" },
  { value: "idea", label: "Idea" },
  { value: "question", label: "Question" },
  { value: "meeting", label: "Meeting" },
  { value: "observation", label: "Observation" },
] as const

export const FAMILIARITY = [
  { value: "new", label: "New" },
  { value: "learning", label: "Learning" },
  { value: "familiar", label: "Familiar" },
  { value: "mastered", label: "Mastered" },
] as const

export const RESOURCE_TYPES = [
  { value: "paper", label: "Paper" },
  { value: "journal_article", label: "Journal article" },
  { value: "conference_paper", label: "Conference paper" },
  { value: "book", label: "Book" },
  { value: "book_chapter", label: "Book chapter" },
  { value: "technical_report", label: "Technical report" },
  { value: "website", label: "Website" },
  { value: "documentation", label: "Documentation" },
  { value: "video", label: "Video" },
  { value: "other", label: "Other" },
] as const

export const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
] as const

export type ReadingStatus = (typeof READING_STATUSES)[number]["value"]
export type ResourceType = (typeof RESOURCE_TYPES)[number]["value"]
export type Priority = (typeof PRIORITIES)[number]["value"]

export interface Tag {
  id: string
  name: string
  color: string | null
}

export interface TagItem extends Tag {
  resource_count: number
}

export interface Membership {
  id: string
  name: string
}

export interface Attachment {
  id: string
  kind: string
  storage_mode: string
  filename: string
  mime_type: string | null
  byte_size: number | null
  sha256: string | null
  external_path: string | null
  available: boolean
  created_at: string
}

export interface ResourceSummary {
  id: string
  type: string
  title: string
  year: number | null
  venue: string | null
  doi: string | null
  authors: string[]
  reading_status: ReadingStatus
  priority: Priority | null
  rating: number | null
  reading_progress: number
  date_added: string
  date_modified: string
  last_accessed_at: string | null
  tags: Tag[]
}

export interface ResourceDetail extends ResourceSummary {
  abstract: string | null
  url: string | null
  publisher: string | null
  personal_notes: string | null
  key_takeaways: string | null
  open_questions: string | null
  findings: string | null
  limitations: string | null
  citation_count: number | null
  keywords: string[]
  field_origins: Record<string, string>
  attachments: Attachment[]
  collections: Membership[]
  projects: Membership[]
}

export interface ResourcePage {
  items: ResourceSummary[]
  total: number
}

export interface Draft {
  type: ResourceType
  title: string
  year: number | null
  abstract: string | null
  doi: string | null
  url: string | null
  publisher: string | null
  venue: string | null
  authors: string[]
  keywords: string[]
}

export interface DuplicateHit {
  id: string
  title: string
  year: number | null
  doi: string | null
  reason: string
}

export interface MetadataPreview {
  draft: Draft
  field_origins: Record<string, string>
  providers: string[]
  warnings: string[]
  duplicates: DuplicateHit[]
  attachment_token: string | null
  external_path: string | null
  sha256: string | null
}

export interface FieldDiff {
  field: string
  label: string
  current: string
  proposed: string
  source: string
  locked: boolean
}

export interface RefreshPreview {
  diffs: FieldDiff[]
  draft: Draft
  field_origins: Record<string, string>
  providers: string[]
  warnings: string[]
}

export interface Collection {
  id: string
  name: string
  description: string | null
  parent_id: string | null
  position: number
  resource_ids: string[]
}

export interface Project {
  id: string
  name: string
  description: string | null
  status: "active" | "paused" | "completed"
  resource_ids: string[]
  created_at: string
  updated_at: string
}

export interface NoteLink {
  target_type: "resource" | "dictionary_entry" | "project" | "note" | string
  target_id: string
  title: string
  page_label: string | null
}

export interface NoteSummary {
  id: string
  title: string
  note_type: string
  pinned: boolean
  archived: boolean
  tags: TagItem[]
  created_at: string
  updated_at: string
}

export interface NoteDetail extends NoteSummary {
  body: string
  links: NoteLink[]
  backlinks: NoteSummary[]
}

export interface DictionarySummary {
  id: string
  term: string
  definition: string
  category: string | null
  familiarity: "new" | "learning" | "familiar" | "mastered" | string
  created_at: string
  updated_at: string
}

export interface DictionaryDetail extends DictionarySummary {
  explanation: string | null
  examples: string | null
  source: string | null
  aliases: { alias: string; kind: string }[]
  tags: TagItem[]
  related: { id: string; term: string }[]
  resources: { resource_id: string; title: string; relation_type: string }[]
  notes: NoteSummary[]
}

export interface ResourceKnowledge {
  notes: NoteSummary[]
  concepts: { id: string; term: string; relation_type: string }[]
}

export interface GraphNode {
  id: string
  entity_type: string
  entity_id: string
  title: string
  href: string
  subtitle: string | null
  year: number | null
  citation_count: number | null
  citation_known: boolean
  year_known: boolean
  size: number
  opacity: number
  shape: string
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  source_title: string
  target_title: string
  relation_type: string
  label: string
  description: string | null
  reference: string | null
  directed: boolean
  created_at: string | null
  editable: boolean
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
  truncated: boolean
}

export interface SearchHit {
  entity_type: string
  entity_id: string
  title: string
  snippet: string
  reading_status: string | null
  year: number | null
  resource_type: string | null
}

export interface Dashboard {
  counts: {
    resources: number
    to_read: number
    reading: number
    read: number
    collections: number
    tags: number
    projects: number
  }
  progress: {
    reading_count: number
    mean_progress: number
    finished: number
    queue: number
  }
  to_read: ResourceSummary[]
  reading: ResourceSummary[]
  recent: ResourceSummary[]
  recent_accessed: ResourceSummary[]
  projects: Project[]
}

export interface RelatedItem {
  resource: ResourceSummary
  reasons: string[]
}

export interface BackupInfo {
  filename: string
  created_at: string
  byte_size: number
}

export function emptyDraft(): Draft {
  return {
    type: "paper",
    title: "",
    year: null,
    abstract: null,
    doi: null,
    url: null,
    publisher: null,
    venue: null,
    authors: [],
    keywords: [],
  }
}
