import { READING_STATUSES, RESOURCE_TYPES } from "@/types"

export function labelFor(options: readonly { value: string; label: string }[], value: string) {
  return options.find((item) => item.value === value)?.label ?? value
}

export function statusLabel(value: string) {
  return labelFor(READING_STATUSES, value)
}

export function typeLabel(value: string) {
  return labelFor(RESOURCE_TYPES, value)
}

export function formatAuthors(authors: string[], limit = 3) {
  if (authors.length === 0) return "Unknown author"
  if (authors.length <= limit) return authors.join(", ")
  return `${authors.slice(0, limit).join(", ")} +${authors.length - limit}`
}

export function formatWhen(value: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date)
}

export function originLabel(source: string | undefined) {
  if (!source || source === "manual") return "Entered by you"
  const names: Record<string, string> = {
    crossref: "Crossref",
    openalex: "OpenAlex",
    arxiv: "arXiv",
    html: "Page metadata",
    pdf: "PDF text",
    filename: "File name",
    url: "The address you pasted",
  }
  return names[source] ?? source
}

export function snippetParts(snippet: string) {
  const parts: { text: string; mark: boolean }[] = []
  const pattern = /\[\[(.*?)\]\]/g
  let cursor = 0
  for (const match of snippet.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > cursor) parts.push({ text: snippet.slice(cursor, index), mark: false })
    parts.push({ text: match[1] ?? "", mark: true })
    cursor = index + match[0].length
  }
  if (cursor < snippet.length) parts.push({ text: snippet.slice(cursor), mark: false })
  return parts.filter((part) => part.text.length > 0)
}

export function entityPath(entityType: string, entityId: string) {
  if (entityType === "note") return `/notes/${entityId}`
  if (entityType === "dictionary") return `/dictionary/${entityId}`
  return `/library/${entityId}`
}

export function entityKind(entityType: string) {
  if (entityType === "note") return "Note"
  if (entityType === "dictionary") return "Term"
  return "Paper"
}

export function fileSize(bytes: number | null) {
  if (bytes == null) return ""
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
