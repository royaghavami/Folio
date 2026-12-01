import type { GraphEdge, GraphNode } from "@/types"

export type Point = { x: number; y: number }
export type Emphasis = "selected" | "near" | "dim" | "idle"

export function placeNodes(nodes: GraphNode[], _edges: GraphEdge[], previous: Record<string, Point> = {}) {
  const positions: Record<string, Point> = {}
  const groups: Record<string, GraphNode[]> = {}
  for (const node of nodes) {
    if (previous[node.id]) {
      positions[node.id] = { ...previous[node.id] }
      continue
    }
    groups[node.entity_type] = [...(groups[node.entity_type] ?? []), node]
  }
  const order = ["resource", "note", "dictionary_entry", "project"]
  let column = 0
  for (const type of order) {
    const group = groups[type] ?? []
    group.forEach((node, index) => {
      positions[node.id] = { x: 80 + column * 360, y: 40 + index * 230 }
    })
    if (group.length > 0) column += 1
  }
  return positions
}

export function emphasisFor(nodeId: string, edges: GraphEdge[], selectedNode: string | null, selectedEdge: string | null): Emphasis {
  if (!selectedNode && !selectedEdge) return "idle"
  if (selectedNode) {
    if (nodeId === selectedNode) return "selected"
    const near = edges.some(
      (edge) =>
        (edge.source === selectedNode && edge.target === nodeId) ||
        (edge.target === selectedNode && edge.source === nodeId),
    )
    return near ? "near" : "dim"
  }
  const edge = edges.find((item) => item.id === selectedEdge)
  if (!edge) return "idle"
  if (nodeId === edge.source || nodeId === edge.target) return "near"
  return "dim"
}

export function edgeEmphasis(edge: GraphEdge, selectedNode: string | null, selectedEdge: string | null): Emphasis {
  if (!selectedNode && !selectedEdge) return "idle"
  if (selectedEdge) return edge.id === selectedEdge ? "selected" : "dim"
  if (edge.source === selectedNode || edge.target === selectedNode) return "near"
  return "dim"
}

export function relationsFor(entityType: string) {
  if (entityType === "resource") {
    return [
      { relation: "cites", target: "resource", label: "Cites a paper" },
      { relation: "related", target: "resource", label: "Related paper" },
      { relation: "introduces", target: "dictionary_entry", label: "Introduces a term" },
      { relation: "discusses", target: "dictionary_entry", label: "Discusses a term" },
    ]
  }
  if (entityType === "note") {
    return [
      { relation: "references", target: "resource", label: "References a paper" },
      { relation: "references", target: "note", label: "References a note" },
      { relation: "explains", target: "dictionary_entry", label: "Explains a term" },
      { relation: "references", target: "project", label: "References a project" },
    ]
  }
  if (entityType === "dictionary_entry") {
    return [{ relation: "related", target: "dictionary_entry", label: "Related term" }]
  }
  return [
    { relation: "contains", target: "resource", label: "Contains a paper" },
    { relation: "contains", target: "note", label: "Contains a note" },
    { relation: "contains", target: "dictionary_entry", label: "Contains a term" },
  ]
}
