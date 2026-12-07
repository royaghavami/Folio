import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import { EntityConnections } from "@/components/graph/EntityConnections"
import { MarkdownView } from "@/components/markdown/MarkdownView"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError } from "@/lib/api"
import { FAMILIARITY, type DictionaryDetail, type DictionarySummary, type ResourceSummary, type TagItem } from "@/types"

export function TermPage() {
  const { entryId } = useParams()
  const navigate = useNavigate()
  const creating = !entryId || entryId === "new"
  const [entry, setEntry] = useState<DictionaryDetail | null>(null)
  const [term, setTerm] = useState("")
  const [definition, setDefinition] = useState("")
  const [explanation, setExplanation] = useState("")
  const [examples, setExamples] = useState("")
  const [category, setCategory] = useState("")
  const [source, setSource] = useState("")
  const [familiarity, setFamiliarity] = useState("new")
  const [aliases, setAliases] = useState("")
  const [abbreviations, setAbbreviations] = useState("")
  const [tagIds, setTagIds] = useState<string[]>([])
  const [relatedIds, setRelatedIds] = useState<string[]>([])
  const [resources, setResources] = useState<{ resource_id: string; relation_type: string; title: string }[]>([])
  const [tags, setTags] = useState<TagItem[]>([])
  const [terms, setTerms] = useState<DictionarySummary[]>([])
  const [papers, setPapers] = useState<ResourceSummary[]>([])
  const [paperId, setPaperId] = useState("")
  const [relation, setRelation] = useState("discusses")
  const [relatedId, setRelatedId] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("")

  useEffect(() => {
    api.tags().then(setTags).catch(() => undefined)
    api.resources({ limit: 100 }).then((page) => setPapers(page.items)).catch(() => undefined)
    api.dictionary({ limit: 200 }).then((page) => setTerms(page.items)).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (creating) return
    api.term(entryId)
      .then(fill)
      .catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : "That term is missing."))
  }, [entryId])

  function fill(item: DictionaryDetail) {
    setEntry(item)
    setTerm(item.term)
    setDefinition(item.definition)
    setExplanation(item.explanation ?? "")
    setExamples(item.examples ?? "")
    setCategory(item.category ?? "")
    setSource(item.source ?? "")
    setFamiliarity(item.familiarity)
    setAliases(item.aliases.filter((alias) => alias.kind !== "abbreviation").map((alias) => alias.alias).join(", "))
    setAbbreviations(item.aliases.filter((alias) => alias.kind === "abbreviation").map((alias) => alias.alias).join(", "))
    setTagIds(item.tags.map((tag) => tag.id))
    setRelatedIds(item.related.map((related) => related.id))
    setResources(item.resources.map((resource) => ({ ...resource })))
  }

  function payload() {
    return {
      term: term.trim(),
      definition,
      explanation: explanation || null,
      examples: examples || null,
      category: category || null,
      source: source || null,
      familiarity,
      tag_ids: tagIds,
      related_ids: relatedIds,
      aliases: [
        ...split(aliases).map((alias) => ({ alias, kind: "alias" })),
        ...split(abbreviations).map((alias) => ({ alias, kind: "abbreviation" })),
      ],
      resources: resources.map((item) => ({ resource_id: item.resource_id, relation_type: item.relation_type })),
    }
  }

  async function save() {
    if (!term.trim()) return
    setStatus("Saving…")
    try {
      const saved = creating ? await api.createTerm(payload()) : await api.updateTerm(entryId, payload())
      setStatus("Saved")
      if (creating) navigate(`/dictionary/${saved.id}`, { replace: true })
      else fill(saved)
    } catch (reason) {
      setStatus("Save failed")
      toast.error(reason instanceof ApiError ? reason.message : "The term was not saved.")
    }
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center justify-between">
        <Link to="/dictionary" className="text-sm text-muted-foreground hover:text-foreground">Dictionary</Link>
        <span className="font-mono text-xs text-muted-foreground">{status}</span>
      </div>
      {creating ? (
        <div className="mt-4">
          <h1 className="read-title">New term</h1>
          <label htmlFor="term-name" className="mt-4 block text-sm">Term name (required)</label>
          <Input id="term-name" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Enter a term name" required aria-describedby="term-name-help" className="mt-2" />
          <p id="term-name-help" className="mt-2 text-sm text-muted-foreground">Enter a name to enable Create.</p>
        </div>
      ) : (
        <Input aria-label="Term name" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Term" className="read-title mt-4 h-auto border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" />
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <select value={familiarity} onChange={(event) => setFamiliarity(event.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          {FAMILIARITY.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <Input value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Category" className="h-9 max-w-48" />
        <Button size="sm" onClick={() => void save()} disabled={!term.trim()}>{creating ? "Create" : "Save"}</Button>
        {!creating && (
          <Button size="sm" variant="outline" onClick={() => {
            void api.deleteTerm(entryId).then(() => navigate("/dictionary")).catch((reason: unknown) => {
              toast.error(reason instanceof ApiError ? reason.message : "The term was not deleted.")
            })
          }}>Delete</Button>
        )}
      </div>
      <label className="read-callout read-callout-definition mt-6 block">
        <span className="read-kicker">Definition</span>
        <Textarea value={definition} onChange={(event) => setDefinition(event.target.value)} rows={3} className="reading-copy mt-2 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" />
      </label>
      <label className="read-callout read-callout-explanation mt-6 block">
        <span className="read-kicker">Explanation</span>
        <Textarea value={explanation} onChange={(event) => setExplanation(event.target.value)} rows={8} className="reading-copy mt-2 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" placeholder="Markdown is fine, including math." />
      </label>
      {explanation.trim() && (
        <div className="mt-3 px-1 py-2">
          <MarkdownView body={explanation} />
        </div>
      )}
      <label className="read-callout read-callout-example mt-4 block">
        <span className="read-kicker">Examples</span>
        <Textarea value={examples} onChange={(event) => setExamples(event.target.value)} rows={3} className="reading-copy mt-2 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" />
      </label>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Other names
          <Input value={aliases} onChange={(event) => setAliases(event.target.value)} placeholder="Comma separated" className="mt-1" />
        </label>
        <label className="text-sm">Abbreviations
          <Input value={abbreviations} onChange={(event) => setAbbreviations(event.target.value)} placeholder="Comma separated" className="mt-1" />
        </label>
      </div>
      <label className="mt-4 block text-sm">Source
        <Input value={source} onChange={(event) => setSource(event.target.value)} className="mt-1" />
      </label>
      <div className="mt-4 flex flex-wrap gap-2">
        {tags.map((tag) => {
          const on = tagIds.includes(tag.id)
          return (
            <button key={tag.id} type="button" onClick={() => setTagIds(on ? tagIds.filter((id) => id !== tag.id) : [...tagIds, tag.id])} className={on ? "rounded-full bg-primary/20 px-2 py-1 text-xs" : "rounded-full border border-border px-2 py-1 text-xs text-muted-foreground"}>
              {tag.name}
            </button>
          )
        })}
      </div>
      {!creating && entryId && <div className="mt-8"><EntityConnections entityType="dictionary_entry" entityId={entryId} /></div>}
      <section className="mt-8">
        <h2 className="read-heading">Related terms</h2>
        <ul className="mt-2 space-y-1">
          {relatedIds.map((id) => (
            <li key={id} className="flex justify-between text-sm">
              <Link to={`/dictionary/${id}`} className="read-link">{terms.find((item) => item.id === id)?.term ?? entry?.related.find((item) => item.id === id)?.term ?? "Term"}</Link>
              <button type="button" className="text-muted-foreground" onClick={() => setRelatedIds(relatedIds.filter((item) => item !== id))}>Remove</button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <select value={relatedId} onChange={(event) => setRelatedId(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">Choose a term</option>
            {terms.filter((item) => item.id !== entryId).map((item) => <option key={item.id} value={item.id}>{item.term}</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!relatedId} onClick={() => { if (!relatedIds.includes(relatedId)) setRelatedIds([...relatedIds, relatedId]); setRelatedId("") }}>Link</Button>
        </div>
      </section>
      <section className="mt-8">
        <h2 className="read-heading">Papers</h2>
        <ul className="mt-2 space-y-1">
          {resources.map((item) => (
            <li key={item.resource_id} className="flex justify-between gap-3 text-sm">
              <Link to={`/library/${item.resource_id}`} className="read-link">{item.title}</Link>
              <span className="text-muted-foreground">{item.relation_type}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <select value={paperId} onChange={(event) => setPaperId(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">Choose a paper</option>
            {papers.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
          <select value={relation} onChange={(event) => setRelation(event.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="discusses">Discusses</option>
            <option value="introduces">Introduces</option>
          </select>
          <Button size="sm" variant="outline" disabled={!paperId} onClick={() => {
            const paper = papers.find((item) => item.id === paperId)
            if (!paper || resources.some((item) => item.resource_id === paper.id)) return
            setResources([...resources, { resource_id: paper.id, title: paper.title, relation_type: relation }])
          }}>Link</Button>
        </div>
      </section>
      {entry && entry.notes.length > 0 && (
        <section className="mt-8">
          <h2 className="read-heading">Notes</h2>
          <ul className="mt-2 space-y-1">
            {entry.notes.map((note) => <li key={note.id}><Link to={`/notes/${note.id}`} className="read-link text-sm">{note.title}</Link></li>)}
          </ul>
        </section>
      )}
    </div>
  )
}

function split(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean)
}
