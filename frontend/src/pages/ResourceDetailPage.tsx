import { useEffect, useRef, useState, type CSSProperties } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import { EntityConnections } from "@/components/graph/EntityConnections"
import { ResourceKnowledgePanel } from "@/components/knowledge/ResourceKnowledge"
import { StatusPicker } from "@/components/library/StatusPicker"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError } from "@/lib/api"
import { useReadingSettings } from "@/lib/reading"
import { fileSize, formatAuthors, originLabel, typeLabel } from "@/lib/format"
import type { Collection, Project, ReadingStatus, RefreshPreview, RelatedItem, ResourceDetail, TagItem } from "@/types"

export function ResourceDetailPage() {
  const { resourceId = "" } = useParams()
  const navigate = useNavigate()
  const [resource, setResource] = useState<ResourceDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [collections, setCollections] = useState<Collection[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [tags, setTags] = useState<TagItem[]>([])
  const [notes, setNotes] = useState("")
  const [takeaways, setTakeaways] = useState("")
  const [questions, setQuestions] = useState("")
  const [findings, setFindings] = useState("")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [refresh, setRefresh] = useState<RefreshPreview | null>(null)
  const [related, setRelated] = useState<RelatedItem[]>([])
  const [path, setPath] = useState("")
  const [reading, setReading] = useState(false)
  const [readingSettings, setReadingSettings] = useReadingSettings()
  const baseline = useRef("")

  useEffect(() => {
    let cancelled = false
    setResource(null)
    api.resource(resourceId)
      .then((item) => {
        if (cancelled) return
        setResource(item)
        const nextNotes = item.personal_notes ?? ""
        const nextTakeaways = item.key_takeaways ?? ""
        const nextQuestions = item.open_questions ?? ""
        const nextFindings = item.findings ?? ""
        baseline.current = JSON.stringify({
          notes: nextNotes,
          takeaways: nextTakeaways,
          questions: nextQuestions,
          findings: nextFindings,
        })
        setNotes(nextNotes)
        setTakeaways(nextTakeaways)
        setQuestions(nextQuestions)
        setFindings(nextFindings)
        void api.touch(resourceId).catch(() => undefined)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof ApiError ? reason.message : "That resource is missing.")
      })
    api.related(resourceId).then(setRelated).catch(() => setRelated([]))
    api.collections().then(setCollections).catch(() => setCollections([]))
    api.projects().then(setProjects).catch(() => setProjects([]))
    api.tags().then(setTags).catch(() => setTags([]))
    return () => {
      cancelled = true
    }
  }, [resourceId])

  useEffect(() => {
    const current = JSON.stringify({ notes, takeaways, questions, findings })
    if (!baseline.current || current === baseline.current) return
    const handle = window.setTimeout(() => {
      baseline.current = current
      api.updateResource(resourceId, {
        personal_notes: notes,
        key_takeaways: takeaways,
        open_questions: questions,
        findings,
      }).catch((reason: unknown) => {
        toast.error(reason instanceof ApiError ? reason.message : "Notes were not saved")
      })
    }, 700)
    return () => window.clearTimeout(handle)
  }, [notes, takeaways, questions, findings, resourceId])

  async function patch(body: Record<string, unknown>) {
    if (!resource) return
    try {
      setResource(await api.updateResource(resource.id, body))
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "That change was not saved")
    }
  }

  async function toggleCollection(collection: Collection) {
    if (!resource) return
    const member = resource.collections.some((item) => item.id === collection.id)
    try {
      if (member) await api.removeMembership(collection.id, resource.id)
      else await api.membership({ resource_id: resource.id, to_collection_id: collection.id, mode: "add" })
      setResource(await api.resource(resource.id))
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "Collection was not updated")
    }
  }

  async function toggleProject(project: Project) {
    if (!resource) return
    const member = resource.projects.some((item) => item.id === project.id)
    try {
      if (member) await api.removeProjectResource(project.id, resource.id)
      else await api.addProjectResource(project.id, resource.id)
      setResource(await api.resource(resource.id))
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "Project was not updated")
    }
  }

  async function toggleTag(tag: TagItem) {
    if (!resource) return
    const ids = resource.tags.some((item) => item.id === tag.id)
      ? resource.tags.filter((item) => item.id !== tag.id).map((item) => item.id)
      : [...resource.tags.map((item) => item.id), tag.id]
    await patch({ tag_ids: ids })
  }

  async function addTag(name: string) {
    const created = await api.createTag(name)
    setTags(await api.tags())
    if (resource && !resource.tags.some((item) => item.id === created.id)) {
      await patch({ tag_ids: [...resource.tags.map((item) => item.id), created.id] })
    }
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!resource) return <p className="text-sm text-muted-foreground">Opening the reference…</p>

  const pdf = resource.attachments.find((item) => item.kind === "pdf" && item.available)
  const readingStyle = reading
    ? ({
        "--reading-size": `${readingSettings.size}px`,
        "--reading-leading": String(readingSettings.leading),
        "--reading-measure": `${readingSettings.measure}px`,
      } as CSSProperties)
    : undefined

  return (
    <div className={reading ? "reading-column" : undefined} style={readingStyle}>
      <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">
        {typeLabel(resource.type)}{resource.year ? ` · ${resource.year}` : ""}{resource.venue ? ` · ${resource.venue}` : ""}
      </p>
      <h1 className="read-title mt-2 max-w-3xl">{resource.title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">{formatAuthors(resource.authors, 8)}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <StatusPicker value={resource.reading_status} onChange={(status: ReadingStatus) => void patch({ reading_status: status })} />
        <button
          type="button"
          onClick={() => setReading((current) => !current)}
          aria-pressed={reading}
          className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
        >
          {reading ? "Exit reading view" : "Reading view"}
        </button>
      </div>
      {reading && (
        <div className="mt-4 flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card/80 px-4 py-3 text-sm">
          <ReadingControl
            label="Size"
            value={readingSettings.size}
            min={15}
            max={22}
            step={1}
            display={`${readingSettings.size}px`}
            onChange={(size) => setReadingSettings({ ...readingSettings, size })}
          />
          <ReadingControl
            label="Line height"
            value={readingSettings.leading}
            min={1.45}
            max={2}
            step={0.05}
            display={readingSettings.leading.toFixed(2)}
            onChange={(leading) => setReadingSettings({ ...readingSettings, leading })}
          />
          <ReadingControl
            label="Width"
            value={readingSettings.measure}
            min={640}
            max={960}
            step={20}
            display={`${readingSettings.measure}px`}
            onChange={(measure) => setReadingSettings({ ...readingSettings, measure })}
          />
        </div>
      )}

      <div className={reading ? "mt-8 space-y-8" : "mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]"}>
        <div className="space-y-8">
          {resource.abstract && (
            <section>
              <Heading source={resource.field_origins.abstract}>Abstract</Heading>
              <p className={reading ? "reading-copy mt-3" : "prose-read mt-3"}>{resource.abstract}</p>
            </section>
          )}
          {!reading && <section className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Progress
              <input
                type="range"
                min={0}
                max={100}
                value={resource.reading_progress}
                onChange={(event) => setResource({ ...resource, reading_progress: Number(event.target.value) })}
                onMouseUp={(event) => void patch({ reading_progress: Number(event.currentTarget.value) })}
                onKeyUp={(event) => void patch({ reading_progress: Number(event.currentTarget.value) })}
                onTouchEnd={(event) => void patch({ reading_progress: Number(event.currentTarget.value) })}
                className="mt-2 w-full accent-[var(--primary)]"
              />
              <span className="font-mono text-xs text-muted-foreground">{resource.reading_progress}%</span>
            </label>
            <label className="text-sm">
              Rating
              <select
                className="mt-2 h-9 w-full rounded-md border border-input bg-transparent px-2"
                value={resource.rating ?? ""}
                onChange={(event) => void patch({ rating: event.target.value ? Number(event.target.value) : null })}
              >
                <option value="">Unrated</option>
                {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{score}</option>)}
              </select>
            </label>
          </section>}
          <section className="space-y-4">
            <Heading>Reading notes</Heading>
            <Note label="Key takeaways" value={takeaways} onChange={setTakeaways} reading={reading} />
            <Note label="Questions" value={questions} onChange={setQuestions} reading={reading} />
            <Note label="Findings" value={findings} onChange={setFindings} reading={reading} />
            <Note label="Personal notes" value={notes} onChange={setNotes} reading={reading} />
            <p className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">Autosaves</p>
          </section>
          <ResourceKnowledgePanel resourceId={resource.id} />
          <EntityConnections entityType="resource" entityId={resource.id} />
          {pdf && (
            <section>
              <Heading>PDF</Heading>
              <iframe title={pdf.filename} src={`/api/attachments/${pdf.id}/file`} className="mt-3 h-[32rem] w-full rounded-lg border border-border bg-card" />
            </section>
          )}
          {!reading && related.length > 0 && (
            <section>
              <Heading>Related in your library</Heading>
              <ul className="mt-2 space-y-2">
                {related.map((item) => (
                  <li key={item.resource.id}>
                    <Link to={`/library/${item.resource.id}`} className="read-link text-sm">{item.resource.title}</Link>
                    <p className="text-xs text-muted-foreground">{item.reasons.join(" · ")}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {!reading && <aside className="space-y-6 text-sm">
          <Meta label="DOI" value={resource.doi} source={resource.field_origins.doi} href={resource.doi ? `https://doi.org/${resource.doi}` : null} />
          <Meta label="URL" value={resource.url} source={resource.field_origins.url} href={resource.url} />
          <Meta label="Publisher" value={resource.publisher} source={resource.field_origins.publisher} />
          <div>
            <label className="block">
              <span className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">Citation count</span>
              <input
                type="number"
                min={0}
                value={resource.citation_count ?? ""}
                placeholder="Unknown"
                aria-label="Citation count"
                className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                onChange={(event) => {
                  const raw = event.target.value
                  if (raw === "") {
                    void patch({ citation_count: null })
                    return
                  }
                  const count = Number(raw)
                  if (!Number.isNaN(count)) void patch({ citation_count: count })
                }}
              />
            </label>
            <div className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">Keywords</div>
            <p className="mt-1">{resource.keywords.join(", ") || "None yet"}</p>
          </div>
          <div>
            <div className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">Tags</div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tags.map((tag) => {
                const on = resource.tags.some((item) => item.id === tag.id)
                return (
                  <button key={tag.id} type="button" onClick={() => void toggleTag(tag)} className={on ? "rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary" : "rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"}>
                    {tag.name}
                  </button>
                )
              })}
            </div>
            <TagEntry onCreate={(name) => void addTag(name)} />
          </div>
          <div>
            <div className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">Collections</div>
            <ul className="mt-2 space-y-1">
              {collections.map((collection) => (
                <li key={collection.id}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={resource.collections.some((item) => item.id === collection.id)} onChange={() => void toggleCollection(collection)} />
                    {collection.name}
                  </label>
                </li>
              ))}
              {collections.length === 0 && <li className="text-muted-foreground">No collections yet.</li>}
            </ul>
          </div>
          <div>
            <div className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">Projects</div>
            <ul className="mt-2 space-y-1">
              {projects.map((project) => (
                <li key={project.id}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={resource.projects.some((item) => item.id === project.id)} onChange={() => void toggleProject(project)} />
                    {project.name}
                  </label>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">Files</div>
            <ul className="mt-2 space-y-3">
              {resource.attachments.map((file) => (
                <li key={file.id} className="border-t border-border pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{file.filename}</span>
                    <span className={file.available ? "text-xs text-primary" : "text-xs text-destructive"}>
                      {file.available ? file.storage_mode : "Missing"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{fileSize(file.byte_size)} {file.external_path ? `· ${file.external_path}` : ""}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {file.available && (
                      <>
                        <a className="text-xs text-primary" href={`/api/attachments/${file.id}/file`} target="_blank" rel="noreferrer">Open</a>
                        <button type="button" className="text-xs text-primary" onClick={() => void api.openAttachment(file.id).catch((reason: unknown) => toast.error(reason instanceof ApiError ? reason.message : "Could not open the file"))}>Open with the system</button>
                      </>
                    )}
                    <button type="button" className="text-xs text-muted-foreground" onClick={() => void api.deleteAttachment(file.id).then(() => api.resource(resource.id).then(setResource))}>Remove record</button>
                  </div>
                  {!file.available && file.storage_mode === "external" && (
                    <form className="mt-2 flex gap-2" onSubmit={(event) => {
                      event.preventDefault()
                      const next = new FormData(event.currentTarget).get("path")
                      void api.relink(file.id, String(next)).then(() => api.resource(resource.id).then(setResource))
                    }}>
                      <Input name="path" placeholder="New absolute path" className="h-8" />
                      <Button type="submit" size="sm" variant="outline">Relink</Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            <label className="mt-3 block text-xs text-muted-foreground">
              Upload a copy
              <input type="file" className="mt-1 block w-full" onChange={(event) => {
                const file = event.target.files?.[0]
                if (!file) return
                void api.uploadAttachment(resource.id, file).then(() => api.resource(resource.id).then(setResource))
              }} />
            </label>
            <form className="mt-2 flex gap-2" onSubmit={(event) => {
              event.preventDefault()
              void api.registerAttachment(resource.id, path).then(() => api.resource(resource.id).then(setResource)).catch((reason: unknown) => toast.error(reason instanceof ApiError ? reason.message : "Path was rejected"))
            }}>
              <Input value={path} onChange={(event) => setPath(event.target.value)} placeholder="Register an existing path" className="h-8" />
              <Button type="submit" size="sm" variant="outline">Link</Button>
            </form>
          </div>
          <div className="flex flex-col gap-2">
            <Button variant="outline" onClick={() => void api.refreshMetadata(resource.id).then(setRefresh).catch((reason: unknown) => toast.error(reason instanceof ApiError ? reason.message : "No refresh available"))}>
              Refresh metadata
            </Button>
            <Button variant="ghost" className="text-destructive" onClick={() => setConfirmDelete(true)}>Delete reference</Button>
          </div>
        </aside>}
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this reference?</AlertDialogTitle>
            <AlertDialogDescription>
              The library record goes away. An external file on disk is left untouched. A managed copy stored by Folio is deleted with the record.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => void api.deleteResource(resource.id).then(() => navigate("/library"))}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {refresh && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-background/75 p-4 backdrop-blur-sm sm:items-center">
          <div className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-lg border border-border bg-popover p-5 shadow-2xl shadow-surface-shadow">
            <h2 className="font-serif text-2xl">Metadata proposal</h2>
            <p className="mt-1 text-xs text-muted-foreground">{refresh.providers.join(", ") || "No provider"} · fields you edited stay put</p>
            <ul className="mt-4 space-y-3">
              {refresh.diffs.length === 0 && <li className="text-sm text-muted-foreground">Nothing new to apply.</li>}
              {refresh.diffs.map((diff) => (
                <li key={diff.field} className="text-sm">
                  <div className="flex justify-between gap-3">
                    <span>{diff.label}</span>
                    <span className="font-mono text-xs text-muted-foreground uppercase">{diff.locked ? "Locked, you edited it" : originLabel(diff.source)}</span>
                  </div>
                  <p className="text-muted-foreground line-through">{diff.current || "Empty"}</p>
                  <p>{diff.proposed}</p>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex gap-2">
              <Button onClick={() => {
                const fields = refresh.diffs.filter((diff) => !diff.locked).map((diff) => diff.field)
                void api.applyMetadata(resource.id, { fields, draft: refresh.draft, field_origins: refresh.field_origins })
                  .then(setResource)
                  .then(() => setRefresh(null))
              }}>Apply unlocked fields</Button>
              <Button variant="ghost" onClick={() => setRefresh(null)}>Dismiss</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Heading({ children, source }: { children: string; source?: string }) {
  return (
    <div className="flex items-baseline justify-between">
      <h2 className="read-heading">{children}</h2>
      {source && <span className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">{originLabel(source)}</span>}
    </div>
  )
}

function Note({
  label,
  value,
  onChange,
  reading,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  reading?: boolean
}) {
  return (
    <label className="block">
      <span className="read-kicker">{label}</span>
      <Textarea
        className="reading-copy mt-2 min-h-32"
        rows={reading ? 6 : 4}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function ReadingControl({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  onChange: (value: number) => void
}) {
  return (
    <label className="min-w-36 flex-1 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        <span className="font-mono text-xs text-muted-foreground">{display}</span>
      </span>
      <input
        type="range"
        className="mt-2 w-full accent-[var(--primary)]"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={display}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

function Meta({ label, value, source, href }: { label: string; value: string | null; source?: string; href?: string | null }) {
  return (
    <div>
      <div className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">{label}{source ? ` · ${originLabel(source)}` : ""}</div>
      {href && value ? <a className="mt-1 block truncate text-primary" href={href} target="_blank" rel="noreferrer">{value}</a> : <p className="mt-1 break-words">{value || "—"}</p>}
    </div>
  )
}

function TagEntry({ onCreate }: { onCreate: (name: string) => void }) {
  const [name, setName] = useState("")
  return (
    <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (name.trim()) { onCreate(name.trim()); setName("") } }}>
      <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="New tag" className="h-8" />
      <Button type="submit" size="sm" variant="outline">Add</Button>
    </form>
  )
}
