import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react"
import { useEffect, useMemo, useRef } from "react"
import { ResearchNode, type ResearchNodeData } from "@/components/graph/ResearchNode"
import { edgeEmphasis, emphasisFor, labelVisible } from "@/lib/graph"
import { useTheme, useGraphPalette } from "@/lib/theme"
import type { GraphEdge, GraphNode } from "@/types"
import "@xyflow/react/dist/style.css"

const nodeTypes = { research: ResearchNode }

export function GraphCanvas(props: {
  nodes: GraphNode[]
  edges: GraphEdge[]
  positions: Record<string, { x: number; y: number }>
  selectedNode: string | null
  selectedEdge: string | null
  showAllLabels: boolean
  onSelectNode: (id: string | null) => void
  onSelectEdge: (id: string | null) => void
  onMove: (id: string, position: { x: number; y: number }) => void
}) {
  return (
    <ReactFlowProvider>
      <CanvasBody {...props} />
    </ReactFlowProvider>
  )
}

function CanvasBody({
  nodes,
  edges,
  positions,
  selectedNode,
  selectedEdge,
  showAllLabels,
  onSelectNode,
  onSelectEdge,
  onMove,
}: {
  nodes: GraphNode[]
  edges: GraphEdge[]
  positions: Record<string, { x: number; y: number }>
  selectedNode: string | null
  selectedEdge: string | null
  showAllLabels: boolean
  onSelectNode: (id: string | null) => void
  onSelectEdge: (id: string | null) => void
  onMove: (id: string, position: { x: number; y: number }) => void
}) {
  const { theme } = useTheme()
  const palette = useGraphPalette()
  const flow = useReactFlow()
  const fitted = useRef(false)
  useEffect(() => {
    if (fitted.current || nodes.length === 0) return
    fitted.current = true
    flow.fitView({ padding: 0.28 })
  }, [flow, nodes.length])
  const flowNodes = useMemo<Node<ResearchNodeData>[]>(
    () =>
      nodes.map((node) => ({
        id: node.id,
        type: "research",
        position: positions[node.id] ?? { x: 0, y: 0 },
        data: {
          title: node.title,
          entityType: node.entity_type,
          shape: node.shape,
          size: node.size,
          opacity: node.opacity,
          emphasis: emphasisFor(node.id, edges, selectedNode, selectedEdge),
          showLabel: labelVisible(node.id, emphasisFor(node.id, edges, selectedNode, selectedEdge), null, nodes.length, showAllLabels),
        },
        style: { width: 176, background: "transparent", border: "none" },
      })),
    [nodes, edges, positions, selectedNode, selectedEdge, showAllLabels],
  )
  const flowEdges = useMemo<Edge[]>(
    () =>
      edges.map((edge) => {
        const emphasis = edgeEmphasis(edge, selectedNode, selectedEdge)
        const color = emphasis === "selected" ? palette.selected : emphasis === "near" ? palette.connection : palette.edge
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          type: "smoothstep",
          interactionWidth: 24,
          label: emphasis === "selected" || emphasis === "near" ? edge.label : undefined,
          style: { stroke: color, strokeWidth: emphasis === "selected" ? 2.4 : 1.4, opacity: emphasis === "dim" ? 0.18 : 0.9 },
          labelStyle: { fill: palette.text, fontSize: 12 },
          markerEnd: edge.directed ? { type: MarkerType.ArrowClosed, color, width: 16, height: 16 } : undefined,
        }
      }),
    [edges, selectedNode, selectedEdge, palette],
  )

  return (
    <div className="folio-graph relative h-full w-full">
      <ReactFlow
        className={theme}
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodeClick={(_, node) => {
          onSelectEdge(null)
          onSelectNode(node.id)
        }}
        onEdgeClick={(_, edge) => {
          onSelectNode(null)
          onSelectEdge(edge.id)
        }}
        onPaneClick={() => {
          onSelectNode(null)
          onSelectEdge(null)
        }}
        onNodeDragStop={(_, node) => onMove(node.id, node.position)}
        minZoom={0.2}
        maxZoom={2}
        style={{ background: palette.background }}
      >
        <Background bgColor={palette.background} color={palette.border} gap={22} />
        <Controls showInteractive={false} />
      </ReactFlow>
      <div className="absolute top-3 right-3 z-10 flex gap-2">
        <button type="button" className="rounded-md border border-border bg-popover px-2 py-1 text-xs" onClick={() => flow.fitView()}>
          Fit
        </button>
        <button type="button" className="rounded-md border border-border bg-popover px-2 py-1 text-xs" onClick={() => flow.setViewport({ x: 0, y: 0, zoom: 1 })}>
          Reset
        </button>
      </div>
    </div>
  )
}
