import { useEffect, useState } from "react"
import { Link } from "react-router"
import { api, ApiError } from "@/lib/api"
import { formatWhen } from "@/lib/format"
import { NOTE_TYPES, type NoteSummary, type TagItem } from "@/types"

export function NotesPage() {
  const [items, setItems] = useState<NoteSummary[]>([])
  const [tags, setTags] = useState<TagItem[]>([])
  const [query, setQuery] = useState("")
  const [noteType, setNoteType] = useState("")
  const [tagId, setTagId] = useState("")
  const [sort, setSort] = useState("modified")
  const [archived, setArchived] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.tags().then(setTags).catch(() => setTags([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api.notes({ q: query || undefined, type: noteType || undefined, tag_id: tagId || undefined, sort, archived })
      .then((page) => {
        if (!cancelled) {
          setItems(page.items)
          setError(null)
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof ApiError ? reason.message : "Notes could not be loaded.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [query, noteType, tagId, sort, archived])

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">Writing</p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight">Notes</h1>
        </div>
        <Link to="/notes/new" className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm text-primary-foreground">
          New note
        </Link>
      </div>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search titles and text"
          aria-label="Search notes"
          className="h-10 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring sm:flex-1"
        />
        <select value={noteType} onChange={(event) => setNoteType(event.target.value)} className="h-10 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All types</option>
          {NOTE_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <select value={tagId} onChange={(event) => setTagId(event.target.value)} className="h-10 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All tags</option>
          {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-10 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="modified">Last edited</option>
          <option value="created">Created</option>
        </select>
        <label className="flex h-10 items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />
          Archived
        </label>
      </div>
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      {loading && <p className="mt-8 text-sm text-muted-foreground">Loading notes…</p>}
      {!loading && items.length === 0 && !error && (
        <div className="mt-8 max-w-lg text-sm leading-relaxed text-muted-foreground">
          <p>Notes stand on their own. One note can point at several papers, so you do not have to copy it into each record.</p>
          <p className="mt-3">
            <Link to="/notes/new" className="text-primary hover:underline">Write the first note</Link>
            {" · "}
            <Link to="/library/new" className="text-primary hover:underline">Add a paper to link</Link>
          </p>
        </div>
      )}
      <ul className="mt-6 divide-y divide-border/70">
        {items.map((note) => (
          <li key={note.id} data-entity="note" className="entity-row py-4">
            <div className="flex items-baseline justify-between gap-3">
              <Link to={`/notes/${note.id}`} className="read-list-title text-2xl">
                {note.pinned ? "Pinned · " : ""}{note.title}
              </Link>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatWhen(note.updated_at)}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {NOTE_TYPES.find((item) => item.value === note.note_type)?.label ?? note.note_type}
              {note.tags.length > 0 ? ` · ${note.tags.map((tag) => tag.name).join(", ")}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
