import type { GraphEdge, GraphNode } from "@/types"

export type Point = { x: number; y: number }
export type Point3 = { x: number; y: number; z: number }
export type Emphasis = "selected" | "near" | "dim" | "idle"

/** Above this many nodes, idle labels are hidden until hover, selection, or Show all labels. */
export const LABEL_CROWD_LIMIT = 16

export function nodeRadius(size: number) {
  const span = Math.min(1, Math.max(0, (size - 34) / 44))
  return 0.32 + span * 0.42
}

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
      positions[node.id] = { x: 80 + column * 400, y: 40 + index * 280 }
    })
    if (group.length > 0) column += 1
  }
  return positions
}

function hashId(id: string) {
  let hash = 2166136261
  for (let index = 0; index < id.length; index += 1) hash = Math.imul(hash ^ id.charCodeAt(index), 16777619)
  return hash >>> 0
}

export function placeNodes3d(nodes: GraphNode[], edges: GraphEdge[], previous: Record<string, Point3> = {}) {
  const positions: Record<string, Point3> = {}
  const mobile = new Set<string>()
  nodes.forEach((node, index) => {
    const kept = previous[node.id]
    if (kept) {
      positions[node.id] = { x: kept.x, y: kept.y, z: kept.z }
      return
    }
    const hash = hashId(node.id)
    const angle = index * 2.399963 + (hash % 360) / 360
    const radius = 2.4 + (hash % 80) / 28
    positions[node.id] = {
      x: Math.cos(angle) * radius,
      y: ((hash % 100) / 50 - 1) * 1.8,
      z: Math.sin(angle) * radius,
    }
    mobile.add(node.id)
  })
  if (mobile.size === 0) return positions
  const ids = nodes.map((node) => node.id)
  const force: Record<string, Point3> = {}
  for (let step = 0; step < 96; step += 1) {
    for (const id of ids) force[id] = { x: 0, y: 0, z: 0 }
    for (let left = 0; left < ids.length; left += 1) {
      for (let right = left + 1; right < ids.length; right += 1) {
        const a = positions[ids[left]]
        const b = positions[ids[right]]
        let dx = a.x - b.x
        let dy = a.y - b.y
        let dz = a.z - b.z
        let dist = Math.hypot(dx, dy, dz)
        if (dist < 0.05) {
          dx = 0.05
          dist = 0.05
        }
        const push = 1.15 / (dist * dist)
        const ux = (dx / dist) * push
        const uy = (dy / dist) * push
        const uz = (dz / dist) * push
        if (mobile.has(ids[left])) addForce(force[ids[left]], ux, uy, uz)
        if (mobile.has(ids[right])) addForce(force[ids[right]], -ux, -uy, -uz)
      }
    }
    for (const edge of edges) {
      const a = positions[edge.source]
      const b = positions[edge.target]
      if (!a || !b) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dz = b.z - a.z
      const dist = Math.max(0.05, Math.hypot(dx, dy, dz))
      const pull = (dist - 6.0) * 0.03
      const ux = (dx / dist) * pull
      const uy = (dy / dist) * pull
      const uz = (dz / dist) * pull
      if (mobile.has(edge.source)) addForce(force[edge.source], ux, uy, uz)
      if (mobile.has(edge.target)) addForce(force[edge.target], -ux, -uy, -uz)
    }
    for (const id of ids) {
      if (!mobile.has(id)) continue
      const point = positions[id]
      const nudge = force[id]
      positions[id] = {
        x: point.x + nudge.x * 0.16 - point.x * 0.012,
        y: point.y + nudge.y * 0.16 - point.y * 0.012,
        z: point.z + nudge.z * 0.16 - point.z * 0.012,
      }
    }
  }
  for (let pass = 0; pass < 16; pass += 1) {
    for (let left = 0; left < ids.length; left += 1) {
      for (let right = left + 1; right < ids.length; right += 1) {
        const a = positions[ids[left]]
        const b = positions[ids[right]]
        const dx = a.x - b.x
        const dy = a.y - b.y
        const dz = a.z - b.z
        const dist = Math.hypot(dx, dy, dz) || 0.05
        if (dist >= 5.1) continue
        const shift = (5.1 - dist) / 2
        const ux = (dx / dist) * shift
        const uy = (dy / dist) * shift
        const uz = (dz / dist) * shift
        if (mobile.has(ids[left])) addForce(a, ux, uy, uz)
        if (mobile.has(ids[right])) addForce(b, -ux, -uy, -uz)
      }
    }
  }
  return positions
}

export function frameCamera(points: Point3[]) {
  if (points.length === 0) return { target: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 2.4, z: 10 } }
  const target = points.reduce(
    (sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y, z: sum.z + point.z }),
    { x: 0, y: 0, z: 0 },
  )
  target.x /= points.length
  target.y /= points.length
  target.z /= points.length
  let radius = 1.2
  for (const point of points) radius = Math.max(radius, Math.hypot(point.x - target.x, point.y - target.y, point.z - target.z))
  const distance = radius * 2.35 + 3.8
  return {
    target,
    position: { x: target.x + distance * 0.32, y: target.y + distance * 0.72, z: target.z + distance * 0.72 },
  }
}

function addForce(point: Point3, x: number, y: number, z: number) {
  point.x += x
  point.y += y
  point.z += z
}

export function labelVisible(
  nodeId: string,
  emphasis: Emphasis,
  hover: string | null,
  nodeCount: number,
  showAll: boolean,
) {
  if (showAll || hover === nodeId) return true
  if (emphasis === "selected" || emphasis === "near") return true
  if (emphasis === "dim") return false
  return nodeCount <= LABEL_CROWD_LIMIT
}

export function labelOffset(id: string) {
  let hash = 2166136261
  for (let index = 0; index < id.length; index += 1) hash = Math.imul(hash ^ id.charCodeAt(index), 16777619)
  const lane = (hash >>> 0) % 4
  const above = lane % 2 === 0
  return { lift: (above ? 1 : -1) * (0.78 + (lane >> 1) * 0.22), shift: (lane - 1.5) * 0.22 }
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
