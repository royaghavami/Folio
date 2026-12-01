import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { api, ApiError } from "@/lib/api"
import { snippetParts, statusLabel, typeLabel } from "@/lib/format"
import type { SearchHit } from "@/types"

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const initial = params.get("q") ?? ""
  const [query, setQuery] = useState(initial)
  const [hits, setHits] = useState<SearchHit[]>([])
  const [error, setError] = useState<string | null>(null)
  const [searched, setSearched] = useState(initial)

  useEffect(() => {
    if (!initial.trim()) return
    api.search(initial).then((result) => setHits(result.items)).catch((reason: unknown) => {
      setError(reason instanceof ApiError ? reason.message : "Search failed")
    })
  }, [initial])

  function submit() {
    const next = query.trim()
    setSearched(next)
    setParams(next ? { q: next } : {})
    if (!next) {
      setHits([])
      return
    }
    api.search(next).then((result) => {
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
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      <ul className="mt-8">
        {hits.map((hit) => (
          <li key={hit.entity_id} className="border-b border-border/70 py-4">
            <div className="font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">
              {hit.entity_type}{hit.resource_type ? ` · ${typeLabel(hit.resource_type)}` : ""}{hit.reading_status ? ` · ${statusLabel(hit.reading_status)}` : ""}
            </div>
            <Link to={`/library/${hit.entity_id}`} className="mt-1 block font-serif text-2xl hover:text-primary">{hit.title}</Link>
            {hit.snippet && (
              <p className="mt-1 text-sm text-muted-foreground">
                {snippetParts(hit.snippet).map((part, index) => part.mark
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
