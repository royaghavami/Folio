import { useEffect, useState } from "react"
import { Link } from "react-router"
import { api, ApiError } from "@/lib/api"
import { FAMILIARITY, type DictionarySummary, type TagItem } from "@/types"

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")

export function DictionaryPage() {
  const [items, setItems] = useState<DictionarySummary[]>([])
  const [recent, setRecent] = useState<DictionarySummary[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [tags, setTags] = useState<TagItem[]>([])
  const [query, setQuery] = useState("")
  const [letter, setLetter] = useState("")
  const [category, setCategory] = useState("")
  const [tagId, setTagId] = useState("")
  const [sort, setSort] = useState("term")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.dictionaryCategories().then(setCategories).catch(() => undefined)
    api.tags().then(setTags).catch(() => undefined)
    api.dictionary({ sort: "modified", limit: 5 }).then((page) => setRecent(page.items)).catch(() => undefined)
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api.dictionary({ q: query || undefined, letter: letter || undefined, category: category || undefined, tag_id: tagId || undefined, sort })
      .then((page) => {
        if (!cancelled) {
          setItems(page.items)
          setError(null)
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof ApiError ? reason.message : "The dictionary could not be loaded.")
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [query, letter, category, tagId, sort])

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">Language</p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight">Dictionary</h1>
        </div>
        <Link to="/dictionary/new" className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm text-primary-foreground">
          New term
        </Link>
      </div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search terms, definitions, aliases"
        aria-label="Search the dictionary"
        className="mt-6 h-11 w-full rounded-md border border-input bg-card/60 px-3 text-sm outline-none focus-visible:border-ring"
        autoFocus
      />
      <div className="mt-3 flex flex-wrap gap-1">
        <button type="button" onClick={() => setLetter("")} className={letter === "" ? "rounded px-1.5 text-sm text-primary" : "rounded px-1.5 text-sm text-muted-foreground"}>All</button>
        {LETTERS.map((item) => (
          <button key={item} type="button" onClick={() => setLetter(item === letter ? "" : item)} className={letter === item ? "rounded px-1.5 text-sm text-primary" : "rounded px-1.5 text-sm text-muted-foreground hover:text-foreground"}>
            {item}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <select value={category} onChange={(event) => setCategory(event.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All categories</option>
          {categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={tagId} onChange={(event) => setTagId(event.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All tags</option>
          {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="term">Alphabetical</option>
          <option value="modified">Recently modified</option>
          <option value="created">Recently added</option>
        </select>
      </div>
      {sort === "term" && recent.length > 0 && !query && !letter && (
        <p className="mt-4 text-sm text-muted-foreground">
          Recent: {recent.map((item, index) => (
            <span key={item.id}>{index > 0 ? ", " : ""}<Link to={`/dictionary/${item.id}`} className="read-link">{item.term}</Link></span>
          ))}
        </p>
      )}
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      {loading && <p className="mt-8 text-sm text-muted-foreground">Loading terms…</p>}
      {!loading && items.length === 0 && !error && (
        <div className="mt-8 max-w-lg text-sm leading-relaxed text-muted-foreground">
          <p>No terms yet. A name and a short definition are enough to start. Link the term to the paper that introduced it so the graph can find it later.</p>
          <p className="mt-3"><Link to="/dictionary/new" className="text-primary hover:underline">Define the first term</Link></p>
        </div>
      )}
      <ul className="mt-4 divide-y divide-border/70">
        {items.map((item) => (
          <li key={item.id} data-entity="dictionary_entry" className="entity-row py-3">
            <div className="flex items-baseline justify-between gap-3">
              <Link to={`/dictionary/${item.id}`} className="read-list-title text-2xl">{item.term}</Link>
              <span className="shrink-0 text-xs text-muted-foreground">
                {FAMILIARITY.find((level) => level.value === item.familiarity)?.label ?? item.familiarity}
                {item.category ? ` · ${item.category}` : ""}
              </span>
            </div>
            {item.definition && <p className="read-secondary mt-1 line-clamp-2">{item.definition}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}
