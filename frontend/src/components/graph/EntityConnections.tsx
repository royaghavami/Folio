import { useEffect, useState } from "react"
import { Link } from "react-router"
import { api } from "@/lib/api"
import type { GraphData } from "@/types"

export function EntityConnections({ entityType, entityId }: { entityType: string; entityId: string }) {
  const [graph, setGraph] = useState<GraphData | null>(null)
  const self = `${entityType}:${entityId}`

  useEffect(() => {
    api.graph({ focus_type: entityType, focus_id: entityId, depth: 1 })
      .then(setGraph)
      .catch(() => setGraph({ nodes: [], edges: [], truncated: false }))
  }, [entityType, entityId])

  const edges = (graph?.edges ?? []).filter((edge) => edge.source === self || edge.target === self)
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="read-heading">Graph connections</h2>
        <Link to={`/graph?focus_type=${entityType}&focus_id=${entityId}&depth=1`} className="read-link text-sm">
          Open in the graph
        </Link>
      </div>
      <ul className="mt-3 space-y-1">
        {edges.map((edge) => (
          <li key={edge.id} data-entity={(edge.source === self ? edge.target : edge.source).split(":")[0]} className="entity-row text-sm text-foreground">
            {edge.label}: {edge.source === self ? edge.target_title : edge.source_title}
          </li>
        ))}
        {graph && edges.length === 0 && <li className="text-sm text-muted-foreground">No stored relationships yet.</li>}
      </ul>
    </section>
  )
}
