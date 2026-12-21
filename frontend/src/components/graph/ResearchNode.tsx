import { BookMarked, FileText, NotebookPen, Waypoints } from "lucide-react"
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react"

export type ResearchNodeData = {
  title: string
  entityType: string
  shape: string
  size: number
  opacity: number
  emphasis: "selected" | "near" | "dim" | "idle"
  showLabel: boolean
}

type ResearchFlowNode = Node<ResearchNodeData, "research">

const icons = {
  resource: FileText,
  note: NotebookPen,
  dictionary_entry: BookMarked,
  project: Waypoints,
}

export function ResearchNode({ data }: NodeProps<ResearchFlowNode>) {
  const Icon = icons[data.entityType as keyof typeof icons] ?? FileText
  const dim = data.emphasis === "dim"
  const selected = data.emphasis === "selected"
  const diamond = data.shape === "diamond"
  return (
    <div data-entity={data.entityType} className="flex w-44 flex-col items-center" style={{ opacity: dim ? 0.22 : data.opacity }} title={data.title}>
      <div
        className={`relative flex items-center justify-center border entity-node ${selected ? "ring-2 ring-foreground" : ""}`}
        style={{
          width: data.size,
          height: data.size,
          borderRadius: data.shape === "circle" ? "999px" : data.shape === "square" ? "6px" : "16px",
          clipPath: diamond ? "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)" : undefined,
        }}
      >
        <Handle type="target" position={Position.Left} className="!bg-transparent !border-0" />
        {!diamond && <Icon className="entity-icon size-4" aria-hidden />}
        {diamond && <Icon className="entity-icon size-4" aria-hidden />}
        <Handle type="source" position={Position.Right} className="!bg-transparent !border-0" />
      </div>
      {data.showLabel && (
        <div className="mt-1 w-full text-center font-sans text-[13px] leading-snug font-medium text-foreground">
          <span className="line-clamp-3">{data.title}</span>
        </div>
      )}
    </div>
  )
}
