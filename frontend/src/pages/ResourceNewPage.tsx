import { useMemo, useState, type ReactNode } from "react"
import { Link, useNavigate } from "react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError } from "@/lib/api"
import { originLabel } from "@/lib/format"
import { PRIORITIES, READING_STATUSES, RESOURCE_TYPES, emptyDraft, type Draft, type MetadataPreview, type ResourceType } from "@/types"

const modes = [
  { id: "doi", label: "DOI" },
  { id: "url", label: "URL" },
  { id: "pdf", label: "PDF" },
  { id: "path", label: "Local file" },
  { id: "manual", label: "Manual" },
] as const

type Mode = (typeof modes)[number]["id"]

export function ResourceNewPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>("doi")
  const [identifier, setIdentifier] = useState("")
  const [path, setPath] = useState("")
  const [draft, setDraft] = useState<Draft>(emptyDraft())
  const [origins, setOrigins] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<MetadataPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("to_read")
  const [priority, setPriority] = useState("")
  const formReady = mode === "manual" || preview !== null

  const authorText = useMemo(() => draft.authors.join("\n"), [draft.authors])
  const keywordText = useMemo(() => draft.keywords.join(", "), [draft.keywords])

  function applyPreview(next: MetadataPreview) {
    setPreview(next)
    setDraft({ ...emptyDraft(), ...next.draft, authors: next.draft.authors ?? [], keywords: next.draft.keywords ?? [] })
    setOrigins(next.field_origins)
    setError(null)
  }

  function edit<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    setOrigins((current) => ({ ...current, [field]: "manual" }))
  }

  async function fetchIdentifier() {
    setBusy(true)
    setError(null)
    try {
      const next = mode === "doi"
        ? await api.lookup({ doi: identifier.trim() })
        : await api.lookup({ url: identifier.trim() })
      applyPreview(next)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Metadata could not be fetched.")
    } finally {
      setBusy(false)
    }
  }

  async function onPdf(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      applyPreview(await api.inspectPdf(file))
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "That PDF could not be read.")
    } finally {
      setBusy(false)
    }
  }

  async function inspectPath(value: string) {
    setBusy(true)
    setError(null)
    try {
      applyPreview(await api.inspectPath(value))
      setPath(value)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "That path could not be used.")
    } finally {
      setBusy(false)
    }
  }

  async function browse() {
    setError(null)
    try {
      const picked = await api.pickFile()
      if (picked.path) await inspectPath(picked.path)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "No file dialog is available. Paste a path.")
    }
  }

  async function save() {
    if (!draft.title.trim()) {
      setError("A title is required.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const created = await api.createResource({
        ...draft,
        title: draft.title.trim(),
        reading_status: status,
        priority: priority || null,
        field_origins: origins,
        metadata_source: preview?.providers[0] ?? "manual",
        attachment_token: preview?.attachment_token,
        external_path: preview?.external_path,
      })
      toast.success("Saved to the library")
      navigate(`/library/${created.id}`)
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "The resource was not saved.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">New reference</p>
      <h1 className="mt-2 font-serif text-4xl tracking-tight">Add to the library</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Start with a DOI or URL when you have one. Fetched fields stay labeled with their source. Edit anything before it is saved. Nothing is written until you confirm. After saving, you can mark the reading status, write a linked note, and attach the terms the paper uses.
      </p>

      <div className="mt-6 flex flex-wrap gap-1">
        {modes.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setMode(item.id)
              setPreview(null)
              setError(null)
              if (item.id === "manual") setDraft(emptyDraft())
            }}
            aria-pressed={mode === item.id}
            className={mode === item.id ? "rounded-md bg-primary/15 px-3 py-1.5 text-sm text-primary" : "rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="space-y-3">
          {(mode === "doi" || mode === "url") && (
            <>
              <Input
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder={mode === "doi" ? "10.1145/…" : "https://"}
                aria-label={mode === "doi" ? "DOI" : "URL"}
              />
              <Button type="button" disabled={busy || !identifier.trim()} onClick={() => void fetchIdentifier()}>
                {busy ? "Fetching…" : "Fetch metadata"}
              </Button>
            </>
          )}
          {mode === "pdf" && (
            <label className="block rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              Drop a PDF or choose one
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="mt-3 block w-full text-xs"
                onChange={(event) => void onPdf(event.target.files?.[0])}
              />
            </label>
          )}
          {mode === "path" && (
            <>
              <Input value={path} onChange={(event) => setPath(event.target.value)} placeholder="/absolute/path/paper.pdf" aria-label="File path" />
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => void browse()}>Browse</Button>
                <Button type="button" disabled={busy || !path.trim()} onClick={() => void inspectPath(path.trim())}>Inspect</Button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                The file stays where it is. Its folder must be listed in FOLIO_LIBRARY_ROOTS, or live in the Folio inbox.
              </p>
            </>
          )}
          {mode === "manual" && (
            <p className="text-sm text-muted-foreground">Type what you know. Empty fields can wait.</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {preview && preview.warnings.map((warning) => (
            <p key={warning} className="text-xs text-muted-foreground">{warning}</p>
          ))}
          {preview && preview.duplicates.length > 0 && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
              <p className="text-primary">Possible duplicates</p>
              <ul className="mt-2 space-y-1">
                {preview.duplicates.map((hit) => (
                  <li key={hit.id}>
                    <Link to={`/library/${hit.id}`} className="underline-offset-2 hover:underline">{hit.title}</Link>
                    <span className="text-muted-foreground"> · {hit.reason}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">You can still save a separate record.</p>
            </div>
          )}
        </div>

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <Field label="Title" source={origins.title}>
            <Input value={draft.title} onChange={(event) => edit("title", event.target.value)} disabled={!formReady} required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" source={origins.type}>
              <Select value={draft.type} disabled={!formReady} onChange={(value) => edit("type", value as ResourceType)} options={RESOURCE_TYPES} />
            </Field>
            <Field label="Year" source={origins.year}>
              <Input
                inputMode="numeric"
                value={draft.year ?? ""}
                disabled={!formReady}
                onChange={(event) => edit("year", event.target.value ? Number(event.target.value) : null)}
              />
            </Field>
          </div>
          <Field label="Authors" hint="One per line" source={origins.authors}>
            <Textarea
              value={authorText}
              disabled={!formReady}
              onChange={(event) => edit("authors", event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))}
              rows={4}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Venue" source={origins.venue}>
              <Input value={draft.venue ?? ""} disabled={!formReady} onChange={(event) => edit("venue", event.target.value)} />
            </Field>
            <Field label="Publisher" source={origins.publisher}>
              <Input value={draft.publisher ?? ""} disabled={!formReady} onChange={(event) => edit("publisher", event.target.value)} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="DOI" source={origins.doi}>
              <Input value={draft.doi ?? ""} disabled={!formReady} onChange={(event) => edit("doi", event.target.value)} />
            </Field>
            <Field label="URL" source={origins.url}>
              <Input value={draft.url ?? ""} disabled={!formReady} onChange={(event) => edit("url", event.target.value)} />
            </Field>
          </div>
          <Field label="Abstract" source={origins.abstract}>
            <Textarea value={draft.abstract ?? ""} disabled={!formReady} rows={6} onChange={(event) => edit("abstract", event.target.value)} />
          </Field>
          <Field label="Keywords" source={origins.keywords}>
            <Input
              value={keywordText}
              disabled={!formReady}
              onChange={(event) => edit("keywords", event.target.value.split(",").map((part) => part.trim()).filter(Boolean))}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Reading status">
              <Select value={status} onChange={setStatus} options={READING_STATUSES} />
            </Field>
            <Field label="Priority">
              <Select value={priority} onChange={setPriority} options={[{ value: "", label: "Unset" }, ...PRIORITIES]} />
            </Field>
          </div>
          <div className="flex gap-2 pt-2">
            <Button type="submit" disabled={busy || !formReady}>Save reference</Button>
            <Button type="button" variant="ghost" onClick={() => navigate("/library")}>Cancel</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function Field({ label, source, hint, children }: { label: string; source?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        <span className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">
          {hint ?? (source ? originLabel(source) : "")}
        </span>
      </span>
      {children}
    </label>
  )
}

function Select({
  value,
  onChange,
  options,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  disabled?: boolean
}) {
  return (
    <select
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  )
}
