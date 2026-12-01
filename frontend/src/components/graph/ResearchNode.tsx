import { BookMarked, FileText, NotebookPen, Waypoints } from "lucide-react"
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react"

export type ResearchNodeData = {
  title: string
  entityType: string
  shape: string
  size: number
  opacity: number
  emphasis: "selected" | "near" | "dim" | "idle"
}

type ResearchFlowNode = Node<ResearchNodeData, "research">

const tones: Record<string, string> = {
  resource: "border-[#aa98dc] bg-[#342d4d]",
  note: "border-[#c4b08a] bg-[#3a3428]",
  dictionary_entry: "border-[#b4c2ee] bg-[#2c3148]",
  project: "border-[#9dbaab] bg-[#24332e]",
}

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
    <div className="flex w-44 flex-col items-center" style={{ opacity: dim ? 0.22 : data.opacity }} title={data.title}>
      <div
        className={`relative flex items-center justify-center border ${tones[data.entityType] ?? tones.resource} ${selected ? "ring-2 ring-[#f4f0fa]" : ""}`}
        style={{
          width: data.size,
          height: data.size,
          borderRadius: data.shape === "circle" ? "999px" : data.shape === "square" ? "6px" : "16px",
          clipPath: diamond ? "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)" : undefined,
        }}
      >
        <Handle type="target" position={Position.Left} className="!bg-transparent !border-0" />
        {!diamond && <Icon className="size-4 text-[#f4f0fa]" aria-hidden />}
        {diamond && <Icon className="size-4 text-[#f4f0fa]" aria-hidden />}
        <Handle type="source" position={Position.Right} className="!bg-transparent !border-0" />
      </div>
      <div className="mt-1 w-full text-center font-sans text-[13px] leading-snug font-medium text-[#f4f0fa]">
        <span className="line-clamp-3">{data.title}</span>
      </div>
    </div>
  )
}
