import { EntityIndicator } from "@/components/knowledge/EntityIndicator"
import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { toast } from "sonner"
import { GraphCanvas } from "@/components/graph/GraphCanvas"
import { GraphPanel } from "@/components/graph/GraphPanel"
import { GraphScene } from "@/components/graph/GraphScene"
import { api, ApiError } from "@/lib/api"
import { LABEL_CROWD_LIMIT, placeNodes, placeNodes3d, type Point3 } from "@/lib/graph"
import type { Collection, GraphData, Project, TagItem } from "@/types"

const nodeChoices = [
  ["resource", "Papers"],
  ["note", "Notes"],
  ["dictionary_entry", "Terms"],
  ["project", "Projects"],
] as const

const relationChoices = ["cites", "related", "references", "explains", "introduces", "discusses", "contains"]

export function GraphPage() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<GraphData>({ nodes: [], edges: [], truncated: false })
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [positions3d, setPositions3d] = useState<Record<string, Point3>>({})
  const [view, setView] = useState<"3d" | "2d">("3d")
  const [showAllLabels, setShowAllLabels] = useState(false)
  const [flyToken, setFlyToken] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState(params.get("q") ?? "")
  const [nodeTypes, setNodeTypes] = useState<string[]>(params.get("node_types")?.split(",") ?? nodeChoices.map(([value]) => value))
  const [relationTypes, setRelationTypes] = useState<string[]>(params.get("relation_types")?.split(",") ?? relationChoices)
  const [collectionId, setCollectionId] = useState(params.get("collection_id") ?? "")
  const [projectId, setProjectId] = useState(params.get("project_id") ?? "")
  const [tagId, setTagId] = useState(params.get("tag_id") ?? "")
  const [yearFrom, setYearFrom] = useState(params.get("year_from") ?? "")
  const [yearTo, setYearTo] = useState(params.get("year_to") ?? "")
  const [depth, setDepth] = useState(params.get("depth") ?? "1")
  const [selectedNode, setSelectedNode] = useState<string | null>(params.get("focus_id") ? `${params.get("focus_type")}:${params.get("focus_id")}` : null)
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null)
  const [collections, setCollections] = useState<Collection[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [tags, setTags] = useState<TagItem[]>([])

  const focusType = params.get("focus_type") ?? ""
  const focusId = params.get("focus_id") ?? ""

  useEffect(() => {
    api.collections().then(setCollections).catch(() => undefined)
    api.projects().then(setProjects).catch(() => undefined)
    api.tags().then(setTags).catch(() => undefined)
  }, [])

  function graphParams() {
    return {
      node_types: nodeTypes.join(","),
      relation_types: relationTypes.join(","),
      collection_id: collectionId || undefined,
      project_id: projectId || undefined,
      tag_id: tagId || undefined,
      year_from: yearFrom || undefined,
      year_to: yearTo || undefined,
      focus_type: focusType || undefined,
      focus_id: focusId || undefined,
      depth: focusId ? depth : undefined,
      q: query.trim() || undefined,
    }
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api.graph(graphParams()).then((graph) => {
      if (cancelled) return
      setData(graph)
      setPositions((current) => placeNodes(graph.nodes, graph.edges, current))
      setPositions3d((current) => ({ ...current, ...placeNodes3d(graph.nodes, graph.edges, current) }))
      setError(null)
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof ApiError ? reason.message : "The graph could not be loaded.")
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [nodeTypes, relationTypes, collectionId, projectId, tagId, yearFrom, yearTo, focusType, focusId, depth, query])

  const searchKey = useRef("")
  useEffect(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) {
      searchKey.current = ""
      return
    }
    const key = `${needle}|${data.nodes.map((item) => item.id).join(",")}`
    if (searchKey.current === key) return
    const match = data.nodes.find((item) => item.title.toLowerCase().includes(needle))
    if (!match) return
    searchKey.current = key
    setSelectedNode(match.id)
    setSelectedEdge(null)
    setFlyToken((current) => current + 1)
  }, [data, query])

  const node = data.nodes.find((item) => item.id === selectedNode) ?? null
  const edge = data.edges.find((item) => item.id === selectedEdge) ?? null
  const active = useMemo(
    () => [collectionId, projectId, tagId, yearFrom, yearTo, query, focusId].some(Boolean) || nodeTypes.length < 4 || relationTypes.length < relationChoices.length,
    [collectionId, projectId, tagId, yearFrom, yearTo, query, focusId, nodeTypes, relationTypes],
  )

  function clearFilters() {
    setQuery("")
    setNodeTypes(nodeChoices.map(([value]) => value))
    setRelationTypes([...relationChoices])
    setCollectionId("")
    setProjectId("")
    setTagId("")
    setYearFrom("")
    setYearTo("")
    setParams({})
  }

  function focus(type: string, id: string) {
    const next = new URLSearchParams(params)
    next.set("focus_type", type)
    next.set("focus_id", id)
    next.set("depth", depth)
    setParams(next)
    setSelectedNode(`${type}:${id}`)
  }

  async function createRelation(relation: string, targetType: string, targetId: string) {
    if (!node) return
    try {
      await api.createEdge({
        source_type: node.entity_type,
        source_id: node.entity_id,
        target_type: targetType,
        target_id: targetId,
        relation_type: relation,
      })
      const graph = await api.graph(graphParams())
      setData(graph)
      setPositions((current) => placeNodes(graph.nodes, graph.edges, current))
      setPositions3d((current) => ({ ...current, ...placeNodes3d(graph.nodes, graph.edges, current) }))
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "The relationship was not saved.")
    }
  }

  async function updateEdge(description: string, reference: string) {
    if (!edge) return
    try {
      await api.updateEdge(edge.id, { description, reference })
      toast.success("Relationship updated")
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "The relationship was not updated.")
    }
  }

  async function deleteEdge() {
    if (!edge) return
    try {
      await api.deleteEdge(edge.id)
      setSelectedEdge(null)
      const graph = await api.graph(graphParams())
      setData(graph)
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "The relationship was not removed.")
    }
  }

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100svh-4.5rem)] flex-col md:-mx-8 md:-my-8">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a node" aria-label="Find a node" className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm sm:w-48" />
        {nodeChoices.map(([value, label]) => (
          <FilterChip key={value} on={nodeTypes.includes(value)} label={label} onClick={() => setNodeTypes(toggle(nodeTypes, value))} />
        ))}
        <select value={collectionId} onChange={(event) => setCollectionId(event.target.value)} aria-label="Collection" className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All collections</option>
          {collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Project" className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All projects</option>
          {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select value={tagId} onChange={(event) => setTagId(event.target.value)} aria-label="Tag" className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All tags</option>
          {tags.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <input value={yearFrom} onChange={(event) => setYearFrom(event.target.value)} placeholder="From" aria-label="Year from" className="h-9 w-20 rounded-md border border-input bg-transparent px-2 text-sm" />
        <input value={yearTo} onChange={(event) => setYearTo(event.target.value)} placeholder="To" aria-label="Year to" className="h-9 w-20 rounded-md border border-input bg-transparent px-2 text-sm" />
        <select value={depth} onChange={(event) => setDepth(event.target.value)} aria-label="Neighborhood depth" className="h-9 rounded-md border border-input bg-transparent px-2 text-sm" disabled={!focusId}>
          <option value="1">One step</option>
          <option value="2">Two steps</option>
          <option value="4">Four steps</option>
        </select>
        {relationChoices.map((value) => (
          <FilterChip key={value} on={relationTypes.includes(value)} label={value} onClick={() => setRelationTypes(toggle(relationTypes, value))} />
        ))}
        {active && <button type="button" className="text-sm text-primary" onClick={clearFilters}>Clear filters</button>}
        <button type="button" aria-pressed={view === "3d"} className={view === "3d" ? "rounded-full border border-primary/40 bg-primary/20 px-2 py-1 text-xs" : "rounded-full border border-border px-2 py-1 text-xs text-muted-foreground"} onClick={() => setView("3d")}>Spatial</button>
        <button type="button" aria-pressed={view === "2d"} className={view === "2d" ? "rounded-full border border-primary/40 bg-primary/20 px-2 py-1 text-xs" : "rounded-full border border-border px-2 py-1 text-xs text-muted-foreground"} onClick={() => setView("2d")}>Flat</button>
        <button type="button" aria-pressed={showAllLabels} className={showAllLabels ? "rounded-full border border-primary/40 bg-primary/20 px-2 py-1 text-xs" : "rounded-full border border-border px-2 py-1 text-xs text-muted-foreground"} onClick={() => setShowAllLabels((current) => !current)}>
          {showAllLabels ? "Hide extra labels" : "Show all labels"}
        </button>
        <p className="basis-full text-xs leading-relaxed text-muted-foreground">
          Paper size is citation count on a log scale. A missing count uses the middle size, not zero. Opacity is publication recency; a missing year stays neutral. Papers are spheres, notes are slabs, terms are diamonds, and projects are cubes. The flat view uses the same shapes in two dimensions. Drag the background to orbit, scroll to zoom, and select a node to fly to it. When the graph is crowded, titles stay on the selection and its neighbors; hover a node or choose Show all labels to read the rest.
        </p>
      </div>
      {error && <p className="px-4 py-2 text-sm text-destructive">{error}</p>}
      {loading && <p className="px-4 py-2 text-sm text-muted-foreground">Loading the graph…</p>}
      {data.truncated && <p className="px-4 py-1 text-xs text-muted-foreground">Showing the first 500 records. Focus a node to narrow it.</p>}
      {!loading && !error && data.nodes.length === 0 && (
        <div className="border-b border-border px-4 py-3 text-sm text-muted-foreground">
          <p>The graph is empty until a paper, note, term, or project exists. Relationships appear only after you store them.</p>
          <p className="mt-2 flex flex-wrap gap-3">
            <Link to="/library/new" className="text-primary hover:underline">Add a paper</Link>
            <Link to="/notes/new" className="text-primary hover:underline">Write a note</Link>
            <Link to="/dictionary/new" className="text-primary hover:underline">Define a term</Link>
          </p>
        </div>
      )}
      {!loading && data.nodes.length > LABEL_CROWD_LIMIT && !showAllLabels && !selectedNode && !selectedEdge && (
        <p className="px-4 py-1 text-xs text-muted-foreground">Titles are hidden on this crowded view. Hover a node, select one, or show all labels.</p>
      )}
      <div className="flex flex-wrap gap-4 border-y border-border px-4 py-2" aria-label="Graph legend">{["resource", "note", "dictionary_entry", "project"].map((type) => <EntityIndicator key={type} type={type} />)}</div>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="min-h-80 min-w-0 flex-1">
          {view === "3d" ? (
            <GraphScene
              nodes={data.nodes}
              edges={data.edges}
              positions={positions3d}
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              flyToken={flyToken}
              showAllLabels={showAllLabels}
              onSelectNode={(id) => {
                setSelectedEdge(null)
                setSelectedNode(id)
                if (id) setFlyToken((current) => current + 1)
              }}
              onSelectEdge={(id) => {
                if (id) setSelectedNode(null)
                setSelectedEdge(id)
              }}
              onMove={(id, position) => setPositions3d((current) => ({ ...current, [id]: position }))}
            />
          ) : (
            <GraphCanvas
              nodes={data.nodes}
              edges={data.edges}
              positions={positions}
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              showAllLabels={showAllLabels}
              onSelectNode={setSelectedNode}
              onSelectEdge={setSelectedEdge}
              onMove={(id, position) => setPositions((current) => ({ ...current, [id]: position }))}
            />
          )}
        </div>
        <GraphPanel
          node={node}
          edge={edge}
          nodes={data.nodes}
          edges={data.edges}
          focused={Boolean(focusId)}
          onFocus={() => node && focus(node.entity_type, node.entity_id)}
          onClearFocus={() => {
            const next = new URLSearchParams(params)
            next.delete("focus_type")
            next.delete("focus_id")
            setParams(next)
          }}
          onCreate={createRelation}
          onUpdate={updateEdge}
          onDelete={deleteEdge}
        />
      </div>
    </div>
  )
}

function FilterChip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={on ? "rounded-full bg-primary/20 px-2 py-1 text-xs" : "rounded-full px-2 py-1 text-xs text-muted-foreground"}>
      {label}
    </button>
  )
}

function toggle(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value]
}
