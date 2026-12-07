import { useState } from "react"
import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { relationsFor } from "@/lib/graph"
import type { GraphEdge, GraphNode } from "@/types"

export function GraphPanel({
  node,
  edge,
  nodes,
  edges,
  onFocus,
  onClearFocus,
  focused,
  onCreate,
  onUpdate,
  onDelete,
}: {
  node: GraphNode | null
  edge: GraphEdge | null
  nodes: GraphNode[]
  edges: GraphEdge[]
  onFocus: () => void
  onClearFocus: () => void
  focused: boolean
  onCreate: (relation: string, targetType: string, targetId: string) => Promise<void>
  onUpdate: (description: string, reference: string) => Promise<void>
  onDelete: () => Promise<void>
}) {
  if (edge) {
    return (
      <EdgePanel edge={edge} onUpdate={onUpdate} onDelete={onDelete} />
    )
  }
  if (!node) {
    return (
      <aside className="w-full border-t border-border bg-card/80 p-4 lg:w-80 lg:border-t-0 lg:border-l">
        <h2 className="read-heading">Graph</h2>
        <p className="read-secondary mt-2">Select a paper, note, term, or project. The lines are relationships you stored, not guesses.</p>
      </aside>
    )
  }
  const neighbors = edges.filter((item) => item.source === node.id || item.target === node.id)
  return (
    <aside className="w-full overflow-auto border-t border-border bg-card/80 p-4 lg:w-80 lg:border-t-0 lg:border-l">
      <p data-entity={node.entity_type} className="entity-label font-mono text-xs tracking-[0.14em] uppercase">{kindLabel(node.entity_type)}</p>
      <h2 className="read-title mt-2 text-[1.7rem]">{node.title}</h2>
      {node.subtitle && <p className="read-secondary mt-2">{node.subtitle}</p>}
      {node.entity_type === "resource" && (
        <p className="mt-3 text-sm text-foreground">
          {node.year_known ? node.year : "Year unknown"}
          {" · "}
          {node.citation_known ? `${node.citation_count} citations` : "Citation count unknown"}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={node.href} className="read-link text-sm">Open record</Link>
        <button type="button" className="text-sm text-primary" onClick={onFocus}>Focus neighborhood</button>
        {focused && <button type="button" className="text-sm text-muted-foreground" onClick={onClearFocus}>Whole graph</button>}
      </div>
      <h3 className="read-kicker mt-5">Direct relationships</h3>
      <ul className="mt-2 space-y-2">
        {neighbors.map((item) => (
          <li key={item.id} className="text-sm text-foreground">
            {item.label}: {item.source === node.id ? item.target_title : item.source_title}
          </li>
        ))}
        {neighbors.length === 0 && <li className="text-sm text-muted-foreground">Nothing connected yet.</li>}
      </ul>
      <ConnectForm node={node} nodes={nodes} onCreate={onCreate} />
    </aside>
  )
}

function EdgePanel({
  edge,
  onUpdate,
  onDelete,
}: {
  edge: GraphEdge
  onUpdate: (description: string, reference: string) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const [description, setDescription] = useState(edge.description ?? "")
  const [reference, setReference] = useState(edge.reference ?? "")
  const [confirming, setConfirming] = useState(false)
  return (
    <aside className="w-full overflow-auto border-t border-border bg-card/80 p-4 lg:w-80 lg:border-t-0 lg:border-l">
      <p className="font-mono text-xs tracking-[0.14em] text-muted-foreground uppercase">Relationship</p>
      <h2 className="read-heading mt-2">{edge.label}</h2>
      <p className="mt-3 text-sm text-foreground">{edge.source_title}</p>
      <p className="text-sm text-muted-foreground">{edge.directed ? "points to" : "is stored toward"}</p>
      <p className="text-sm text-foreground">{edge.target_title}</p>
      {edge.editable ? (
        <form className="mt-4 space-y-2" onSubmit={(event) => { event.preventDefault(); void onUpdate(description, reference) }}>
          <label className="block text-sm">Context
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="mt-1 w-full rounded-md border border-input bg-transparent px-2 py-1" />
          </label>
          <label className="block text-sm">Source
            <input value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2" />
          </label>
          <Button type="submit" size="sm">Save relationship</Button>
        </form>
      ) : (
        <p className="read-secondary mt-4">This link is stored with the record itself. You can remove it here.</p>
      )}
      {!confirming ? (
        <Button className="mt-4" variant="ghost" size="sm" onClick={() => setConfirming(true)}>Remove relationship</Button>
      ) : (
        <div className="mt-4 flex gap-2">
          <Button size="sm" variant="destructive" onClick={() => void onDelete()}>Confirm remove</Button>
          <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>Keep</Button>
        </div>
      )}
    </aside>
  )
}

function ConnectForm({
  node,
  nodes,
  onCreate,
}: {
  node: GraphNode
  nodes: GraphNode[]
  onCreate: (relation: string, targetType: string, targetId: string) => Promise<void>
}) {
  const options = relationsFor(node.entity_type)
  const [choice, setChoice] = useState(0)
  const [targetId, setTargetId] = useState("")
  const selected = options[choice] ?? options[0]
  const targets = nodes.filter((item) => item.entity_type === selected.target && item.id !== node.id)
  return (
    <form
      className="mt-5 space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (!targetId) return
        void onCreate(selected.relation, selected.target, targetId).then(() => setTargetId(""))
      }}
    >
      <h3 className="read-kicker">Add a relationship</h3>
      <select className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" value={choice} onChange={(event) => { setChoice(Number(event.target.value)); setTargetId("") }} aria-label="Relationship type">
        {options.map((item, index) => <option key={`${item.relation}-${item.target}`} value={index}>{item.label}</option>)}
      </select>
      <select className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" value={targetId} onChange={(event) => setTargetId(event.target.value)} aria-label="Relationship target">
        <option value="">Choose a record</option>
        {targets.map((item) => <option key={item.id} value={item.entity_id}>{item.title}</option>)}
      </select>
      <Button type="submit" size="sm" variant="outline" disabled={!targetId}>Create</Button>
    </form>
  )
}

function kindLabel(entityType: string) {
  if (entityType === "resource") return "Paper"
  if (entityType === "note") return "Note"
  if (entityType === "dictionary_entry") return "Term"
  return "Project"
}
