import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { api, ApiError } from "@/lib/api"
import { entityKind, entityPath, snippetParts, statusLabel, typeLabel } from "@/lib/format"
import type { SearchHit } from "@/types"

function readableSnippet(snippet: string) {
  return snippet.replace(/```[\w-]*/g, "").replace(/^#{1,6}\s+/gm, "")
}

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const initial = params.get("q") ?? ""
  const [query, setQuery] = useState(initial)
  const [hits, setHits] = useState<SearchHit[]>([])
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState(params.get("type") ?? "all")
  const [searched, setSearched] = useState(initial)

  useEffect(() => {
    if (!initial.trim()) return
    api.search(initial, kind).then((result) => setHits(result.items)).catch((reason: unknown) => {
      setError(reason instanceof ApiError ? reason.message : "Search failed")
    })
  }, [initial, kind])

  function submit() {
    const next = query.trim()
    setSearched(next)
    const nextParams: Record<string, string> = {}
    if (next) nextParams.q = next
    if (kind !== "all") nextParams.type = kind
    setParams(nextParams)
    if (!next) {
      setHits([])
      return
    }
    api.search(next, kind).then((result) => {
      setHits(result.items)
      setError(null)
    }).catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : "Search failed"))
  }

  return (
    <div>
      <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">Find</p>
      <h1 className="mt-2 font-serif text-4xl tracking-tight">Search</h1>
      <form className="mt-6 flex gap-2" onSubmit={(event) => { event.preventDefault(); submit() }}>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Titles, abstracts, authors, extracted PDF text"
          className="h-10 min-w-0 flex-1 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring"
          autoFocus
        />
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm text-primary-foreground">Search</button>
      </form>
      <div className="mt-3 flex gap-2">
        {[["all", "All"], ["resource", "Papers"], ["note", "Notes"], ["dictionary", "Terms"]].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setKind(value)}
            className={kind === value ? "rounded-full bg-primary/20 px-3 py-1 text-sm" : "rounded-full px-3 py-1 text-sm text-muted-foreground"}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      <ul className="mt-8">
        {hits.map((hit) => (
          <li key={hit.entity_id} data-entity={hit.entity_type} className="entity-row border-b border-border/70 py-4">
            <div className="entity-label font-mono text-xs tracking-[0.12em] uppercase">
              {entityKind(hit.entity_type)}{hit.resource_type ? ` · ${typeLabel(hit.resource_type)}` : ""}{hit.reading_status ? ` · ${statusLabel(hit.reading_status)}` : ""}
            </div>
            <Link to={entityPath(hit.entity_type, hit.entity_id)} className="read-list-title mt-1 block text-2xl">{hit.title}</Link>
            {hit.snippet && (
              <p className="read-secondary mt-1">
                {snippetParts(readableSnippet(hit.snippet)).map((part, index) => part.mark
                  ? <mark key={index} className="bg-primary/20 text-foreground">{part.text}</mark>
                  : <span key={index}>{part.text}</span>)}
              </p>
            )}
          </li>
        ))}
      </ul>
      {searched && hits.length === 0 && !error && (
        <p className="mt-8 text-sm text-muted-foreground">No matches for “{searched}”.</p>
      )}
    </div>
  )
}
