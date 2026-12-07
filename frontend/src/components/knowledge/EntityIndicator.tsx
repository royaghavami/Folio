import { BookMarked, FileText, Network, NotebookPen, Waypoints } from "lucide-react"

const entities = {
  resource: { label: "Paper", icon: FileText },
  note: { label: "Note", icon: NotebookPen },
  dictionary: { label: "Term", icon: BookMarked },
  dictionary_entry: { label: "Term", icon: BookMarked },
  project: { label: "Project", icon: Waypoints },
  connection: { label: "Connections", icon: Network },
}

export function EntityIndicator({ type }: { type: string }) {
  const entity = entities[type as keyof typeof entities]
  if (!entity) return null
  return <span data-entity={type} className="entity-label inline-flex items-center gap-1.5 text-xs"><entity.icon className="size-3.5" aria-hidden />{entity.label}</span>
}
