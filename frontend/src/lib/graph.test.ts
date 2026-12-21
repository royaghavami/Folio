import { describe, expect, it } from "vitest"
import { edgeEmphasis, emphasisFor, frameCamera, labelVisible, nodeRadius, placeNodes, placeNodes3d, relationsFor } from "@/lib/graph"
import type { GraphEdge, GraphNode } from "@/types"

const paper = (id: string, title: string): GraphNode => ({
  id: `resource:${id}`,
  entity_type: "resource",
  entity_id: id,
  title,
  href: `/library/${id}`,
  subtitle: null,
  year: 2020,
  citation_count: null,
  citation_known: false,
  year_known: true,
  size: 52,
  opacity: 0.72,
  shape: "circle",
})

const edge = (id: string, source: string, target: string): GraphEdge => ({
  id,
  source,
  target,
  source_title: source,
  target_title: target,
  relation_type: "cites",
  label: "Cites",
  description: null,
  reference: null,
  directed: true,
  created_at: null,
  editable: true,
})

function distance(left: { x: number; y: number; z: number }, right: { x: number; y: number; z: number }) {
  return Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z)
}

describe("graph interaction", () => {
  it("keeps a dragged node in place when the graph is laid out again", () => {
    const nodes = [paper("a", "One"), paper("b", "Two")]
    const edges = [edge("rel/1", "resource:a", "resource:b")]
    const first = placeNodes(nodes, edges)
    const moved = { ...first, "resource:a": { x: 40, y: 80 } }
    const second = placeNodes(nodes, edges, moved)
    expect(second["resource:a"]).toEqual({ x: 40, y: 80 })
  })

  it("dims everything that is not the selection or its neighbor", () => {
    const edges = [edge("rel/1", "resource:a", "resource:b")]
    expect(emphasisFor("resource:a", edges, "resource:a", null)).toBe("selected")
    expect(emphasisFor("resource:b", edges, "resource:a", null)).toBe("near")
    expect(emphasisFor("resource:c", edges, "resource:a", null)).toBe("dim")
    expect(edgeEmphasis(edges[0], null, "rel/1")).toBe("selected")
    expect(edgeEmphasis(edge("rel/2", "resource:c", "resource:d"), null, "rel/1")).toBe("dim")
  })

  it("settles a 3d layout once and keeps a moved node where it was left", () => {
    const nodes = [paper("a", "One"), paper("b", "Two"), paper("c", "Three")]
    const edges = [edge("rel/1", "resource:a", "resource:b")]
    const first = placeNodes3d(nodes, edges)
    const again = placeNodes3d(nodes, edges)
    expect(again).toEqual(first)
    const pair = distance(first["resource:a"], first["resource:b"])
    expect(pair).toBeGreaterThan(1.2)
    expect(pair).toBeLessThan(12)
    const moved = { ...first, "resource:a": { x: 4, y: 1, z: -2 } }
    const kept = placeNodes3d(nodes, edges, moved)
    expect(kept["resource:a"]).toEqual({ x: 4, y: 1, z: -2 })
    expect(nodeRadius(34)).toBeLessThan(nodeRadius(52))
    expect(nodeRadius(52)).toBeLessThan(nodeRadius(78))
    const frame = frameCamera(Object.values(first))
    expect(frame.position.z).toBeGreaterThan(frame.target.z)
  })

  it("offers relationship types that match the selected record", () => {
    expect(relationsFor("resource").map((item) => item.relation)).toContain("cites")
    expect(relationsFor("note").some((item) => item.relation === "explains")).toBe(true)
    expect(relationsFor("project").every((item) => item.relation === "contains")).toBe(true)
  })

  it("keeps labels available when a crowded graph hides the idle titles", () => {
    expect(labelVisible("resource:a", "idle", null, 8, false)).toBe(true)
    expect(labelVisible("resource:a", "idle", null, 24, false)).toBe(false)
    expect(labelVisible("resource:a", "idle", "resource:a", 24, false)).toBe(true)
    expect(labelVisible("resource:a", "selected", null, 24, false)).toBe(true)
    expect(labelVisible("resource:b", "near", null, 24, false)).toBe(true)
    expect(labelVisible("resource:c", "dim", null, 24, false)).toBe(false)
    expect(labelVisible("resource:c", "dim", null, 24, true)).toBe(true)
  })
})
