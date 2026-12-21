import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { toast } from "sonner"
import { ResourceRow } from "@/components/library/ResourceRow"
import { api, ApiError } from "@/lib/api"
import { READING_STATUSES, RESOURCE_TYPES, type ReadingStatus, type ResourceSummary } from "@/types"

export function LibraryPage() {
  const [params, setParams] = useSearchParams()
  const status = params.get("status") ?? ""
  const type = params.get("type") ?? ""
  const q = params.get("q") ?? ""
  const [query, setQuery] = useState(q)
  const [items, setItems] = useState<ResourceSummary[]>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setQuery(q)
  }, [q])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api.resources({ q, status, type, sort: q ? "added" : "added", limit: 100 })
      .then((page) => {
        if (cancelled) return
        setItems(page.items)
        setTotal(page.total)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof ApiError ? reason.message : "The library could not be loaded.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [q, status, type])

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }

  async function changeStatus(resource: ResourceSummary, next: ReadingStatus) {
    const previous = items
    setItems(items.map((item) => (item.id === resource.id ? { ...item, reading_status: next } : item)))
    try {
      await api.updateResource(resource.id, { reading_status: next })
    } catch (reason) {
      setItems(previous)
      toast.error(reason instanceof ApiError ? reason.message : "Status was not saved")
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">Library</p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight">References</h1>
        </div>
        <p className="text-sm text-muted-foreground">{loading ? "Looking…" : `${total} shown`}</p>
      </div>

      <form
        className="mt-6 flex flex-col gap-3 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          setFilter("q", query.trim())
        }}
      >
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Title, author, DOI, abstract…"
          className="h-9 w-full shrink-0 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring sm:min-w-0 sm:flex-1"
        />
        <button type="submit" className="h-9 shrink-0 rounded-md bg-primary px-3 text-sm text-primary-foreground">
          Search
        </button>
      </form>

      <div className="mt-4 flex flex-wrap gap-1.5">
        <FilterChip active={!status} onClick={() => setFilter("status", "")}>Any status</FilterChip>
        {READING_STATUSES.map((item) => (
          <FilterChip key={item.value} active={status === item.value} onClick={() => setFilter("status", item.value)}>
            {item.label}
          </FilterChip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <FilterChip active={!type} onClick={() => setFilter("type", "")}>Any type</FilterChip>
        {RESOURCE_TYPES.map((item) => (
          <FilterChip key={item.value} active={type === item.value} onClick={() => setFilter("type", item.value)}>
            {item.label}
          </FilterChip>
        ))}
      </div>

      <div className="mt-6">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!error && !loading && items.length === 0 && (
          <div className="border-t border-border py-8 text-sm text-muted-foreground">
            <p>Nothing is here yet. Add a paper from a DOI, a URL, a PDF, or a file already on this computer. Fetched metadata stays a suggestion until you save it.</p>
            <p className="mt-3"><Link to="/library/new" className="text-primary hover:underline">Add a resource</Link></p>
          </div>
        )}
        {items.map((resource) => (
          <ResourceRow key={resource.id} resource={resource} onStatus={(next) => void changeStatus(resource, next)} />
        ))}
      </div>
    </div>
  )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        active
          ? "rounded-full bg-primary/15 px-2.5 py-1 text-xs text-primary"
          : "rounded-full px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
      }
    >
      {children}
    </button>
  )
}
