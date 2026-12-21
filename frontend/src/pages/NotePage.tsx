import { useEffect, useRef, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { EntityConnections } from "@/components/graph/EntityConnections"
import { QuickCapture } from "@/components/knowledge/QuickCapture"
import { NoteImages } from "@/components/knowledge/NoteImages"
import { MarkdownEditor } from "@/components/markdown/MarkdownEditor"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"
import { formatWhen } from "@/lib/format"
import {
  NOTE_TYPES,
  type DictionarySummary,
  type NoteDetail,
  type NoteLink,
  type Project,
  type ResourceSummary,
  type TagItem,
} from "@/types"

type DraftLink = { target_type: string; target_id: string; page_label?: string | null; title: string }

export function NotePage() {
  const { noteId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const creating = !noteId || noteId === "new"
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [uploadingImages, setUploadingImages] = useState(false)
  const [noteType, setNoteType] = useState("general")
  const [pinned, setPinned] = useState(false)
  const [archived, setArchived] = useState(false)
  const [tagIds, setTagIds] = useState<string[]>([])
  const [links, setLinks] = useState<DraftLink[]>([])
  const [tags, setTags] = useState<TagItem[]>([])
  const [papers, setPapers] = useState<ResourceSummary[]>([])
  const [terms, setTerms] = useState<DictionarySummary[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [notes, setNotes] = useState<NoteDetail["backlinks"]>([])
  const [backlinks, setBacklinks] = useState<NoteDetail["backlinks"]>([])
  const [updatedAt, setUpdatedAt] = useState("")
  const [status, setStatus] = useState(creating ? "Not saved" : "Saved")
  const [error, setError] = useState<string | null>(null)
  const [selection, setSelection] = useState("")
  const [capture, setCapture] = useState(false)
  const [addKind, setAddKind] = useState("resource")
  const [addId, setAddId] = useState("")
  const saved = useRef("")
  const idRef = useRef(creating ? "" : noteId)

  useEffect(() => {
    api.tags().then(setTags).catch(() => undefined)
    api.resources({ limit: 100 }).then((page) => setPapers(page.items)).catch(() => undefined)
    api.dictionary({ limit: 200 }).then((page) => setTerms(page.items)).catch(() => undefined)
    api.projects().then(setProjects).catch(() => undefined)
    api.notes({ limit: 200 }).then((page) => setNotes(page.items)).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (creating) {
      const resource = params.get("resource")
      if (resource) {
        api.resource(resource).then((item) => {
          setLinks([{ target_type: "resource", target_id: item.id, title: item.title }])
          if (!title) setTitle(`Notes on ${item.title}`)
        }).catch(() => undefined)
      }
      return
    }
    api.note(noteId)
      .then((note) => apply(note))
      .catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : "That note is missing."))
  }, [noteId])

  function apply(note: NoteDetail) {
    idRef.current = note.id
    setTitle(note.title)
    setBody(note.body)
    setNoteType(note.note_type)
    setPinned(note.pinned)
    setArchived(note.archived)
    setTagIds(note.tags.map((tag) => tag.id))
    setLinks(note.links.map((link) => ({ ...link })))
    setBacklinks(note.backlinks)
    setUpdatedAt(note.updated_at)
    saved.current = payloadKey(note)
    setStatus("Saved")
  }

  function currentKey() {
    return JSON.stringify({ title, body, noteType, pinned, archived, tagIds, links: links.map(linkPayload) })
  }

  useEffect(() => {
    if (!idRef.current) return
    if (currentKey() === saved.current) return
    setStatus("Unsaved")
    const handle = window.setTimeout(() => {
      void persist()
    }, 700)
    return () => window.clearTimeout(handle)
  }, [title, body, noteType, pinned, archived, tagIds, links])

  async function persist() {
    const id = idRef.current
    if (!id || !title.trim()) return
    setStatus("Saving…")
    try {
      const note = await api.updateNote(id, bodyPayload())
      saved.current = payloadKey(note)
      setBacklinks(note.backlinks)
      setUpdatedAt(note.updated_at)
      setStatus("Saved")
    } catch (reason) {
      setStatus("Save failed")
      toast.error(reason instanceof ApiError ? reason.message : "The note was not saved.")
    }
  }

  async function create() {
    if (!title.trim()) return
    setStatus("Saving…")
    try {
      const note = await api.createNote(bodyPayload())
      apply(note)
      navigate(`/notes/${note.id}`, { replace: true })
    } catch (reason) {
      setStatus("Save failed")
      toast.error(reason instanceof ApiError ? reason.message : "The note was not saved.")
    }
  }

  function bodyPayload() {
    return {
      title: title.trim(),
      body,
      note_type: noteType,
      pinned,
      archived,
      tag_ids: tagIds,
      links: links.map(linkPayload),
    }
  }

  function addLink() {
    if (!addId || links.some((link) => link.target_type === addKind && link.target_id === addId)) return
    const titleFor = optionsFor(addKind).find((item) => item.id === addId)?.label ?? "Linked item"
    setLinks([...links, { target_type: addKind, target_id: addId, title: titleFor }])
    setAddId("")
  }

  function optionsFor(kind: string) {
    if (kind === "resource") return papers.map((item) => ({ id: item.id, label: item.title }))
    if (kind === "dictionary_entry") return terms.map((item) => ({ id: item.id, label: item.term }))
    if (kind === "project") return projects.map((item) => ({ id: item.id, label: item.name }))
    return notes.filter((item) => item.id !== idRef.current).map((item) => ({ id: item.id, label: item.title }))
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/notes" className="text-sm text-muted-foreground hover:text-foreground">All notes</Link>
        <p className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">{status}</p>
      </div>
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Note title"
        className="read-title mt-4 w-full bg-transparent outline-none placeholder:text-muted-foreground"
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <select value={noteType} onChange={(event) => setNoteType(event.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          {NOTE_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" className="size-4" checked={pinned} onChange={(event) => setPinned(event.target.checked)} /> Pin
        </label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" className="size-4" checked={archived} onChange={(event) => setArchived(event.target.checked)} /> Archive
        </label>
        {creating ? (
          <Button size="sm" onClick={() => void create()} disabled={!title.trim() || uploadingImages}>{uploadingImages ? "Uploading images…" : "Create note"}</Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => {
            if (!idRef.current) return
            void api.deleteNote(idRef.current).then(() => navigate("/notes")).catch((reason: unknown) => {
              toast.error(reason instanceof ApiError ? reason.message : "The note was not deleted.")
            })
          }}>Delete</Button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {tags.map((tag) => {
          const on = tagIds.includes(tag.id)
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() => setTagIds(on ? tagIds.filter((id) => id !== tag.id) : [...tagIds, tag.id])}
              className={on ? "rounded-full bg-primary/20 px-2 py-1 text-xs text-foreground" : "rounded-full border border-border px-2 py-1 text-xs text-muted-foreground"}
            >
              {tag.name}
            </button>
          )
        })}
      </div>
      <NoteImages body={body} setBody={setBody} uploading={uploadingImages} setUploading={setUploadingImages} />
      <div className="mt-5">
        <MarkdownEditor value={body} onChange={setBody} onSelection={setSelection} />
      </div>
      {selection.trim().length > 1 && !creating && (
        <button type="button" className="mt-2 text-sm text-primary" onClick={() => setCapture(true)}>
          Save “{selection.trim().slice(0, 80)}” as a dictionary term
        </button>
      )}
      {!creating && idRef.current && <div className="mt-8"><EntityConnections entityType="note" entityId={idRef.current} /></div>}
      <section className="mt-8">
        <h2 className="read-heading">Linked to</h2>
        <ul className="mt-3 space-y-2">
          {links.map((link) => (
            <li key={`${link.target_type}:${link.target_id}`} className="flex items-center justify-between gap-3 text-sm">
              <Link to={href(link)} className="read-link">{link.title}</Link>
              <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setLinks(links.filter((item) => item !== link))}>Remove</button>
            </li>
          ))}
          {links.length === 0 && <li className="text-sm text-muted-foreground">Nothing linked yet. Choose a paper, term, project, or note below so this observation stays attached to the source.</li>}
        </ul>
        <div className="mt-3 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          <select value={addKind} onChange={(event) => { setAddKind(event.target.value); setAddId("") }} className="h-9 shrink-0 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="resource">Paper</option>
            <option value="dictionary_entry">Term</option>
            <option value="project">Project</option>
            <option value="note">Note</option>
          </select>
          <select value={addId} onChange={(event) => setAddId(event.target.value)} className="h-9 min-h-9 w-full shrink-0 rounded-md border border-input bg-transparent px-2 text-sm sm:min-w-0 sm:flex-1">
            <option value="">Choose…</option>
            {optionsFor(addKind).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <Button size="sm" variant="outline" onClick={addLink} disabled={!addId}>Link</Button>
        </div>
      </section>
      {backlinks.length > 0 && (
        <section className="mt-8">
          <h2 className="read-heading">Mentioned by</h2>
          <ul className="mt-2 space-y-1">
            {backlinks.map((item) => (
              <li key={item.id}><Link to={`/notes/${item.id}`} className="read-link text-sm">{item.title}</Link></li>
            ))}
          </ul>
        </section>
      )}
      {!creating && idRef.current && (
        <p className="mt-6 text-xs text-muted-foreground">Last edited {formatWhen(updatedAt)}</p>
      )}
      <QuickCapture
        key={selection}
        mode={capture ? "term" : null}
        prefillTerm={selection.trim()}
        noteId={idRef.current || undefined}
        onClose={() => {
          setCapture(false)
          if (idRef.current) api.note(idRef.current).then(apply).catch(() => undefined)
        }}
      />
    </div>
  )
}

function linkPayload(link: DraftLink | NoteLink) {
  return { target_type: link.target_type, target_id: link.target_id, page_label: link.page_label ?? null }
}

function payloadKey(note: NoteDetail) {
  return JSON.stringify({
    title: note.title,
    body: note.body,
    noteType: note.note_type,
    pinned: note.pinned,
    archived: note.archived,
    tagIds: note.tags.map((tag) => tag.id),
    links: note.links.map(linkPayload),
  })
}

function href(link: DraftLink) {
  if (link.target_type === "resource") return `/library/${link.target_id}`
  if (link.target_type === "dictionary_entry") return `/dictionary/${link.target_id}`
  if (link.target_type === "note") return `/notes/${link.target_id}`
  return "/projects"
}
