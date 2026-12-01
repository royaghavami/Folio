import { Link } from "react-router"
import { formatAuthors, formatWhen, statusLabel, typeLabel } from "@/lib/format"
import type { ResourceSummary } from "@/types"

export function ResourceRow({
  resource,
  onStatus,
}: {
  resource: ResourceSummary
  onStatus?: (status: ResourceSummary["reading_status"]) => void
}) {
  return (
    <article className="group grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border/70 py-3.5 last:border-b-0">
      <div className="min-w-0">
        <Link to={`/library/${resource.id}`} className="block">
          <h3 className="truncate font-serif text-lg leading-snug tracking-tight group-hover:text-primary">
            {resource.title}
          </h3>
        </Link>
        <p className="mt-1 truncate text-sm text-muted-foreground">
          {formatAuthors(resource.authors)}
          {resource.year ? ` · ${resource.year}` : ""}
          {resource.venue ? ` · ${resource.venue}` : ""}
        </p>
        <p className="mt-1 font-mono text-[10px] tracking-wide text-muted-foreground uppercase">
          {typeLabel(resource.type)} · added {formatWhen(resource.date_added)}
        </p>
      </div>
      <div className="flex flex-col items-end gap-2">
        {onStatus ? (
          <label className="text-xs text-muted-foreground">
            <span className="sr-only">Reading status for {resource.title}</span>
            <select
              className="rounded-md border border-input bg-transparent px-2 py-1 text-xs text-foreground"
              value={resource.reading_status}
              onChange={(event) => onStatus(event.target.value as ResourceSummary["reading_status"])}
            >
              {["to_read", "reading", "read", "reference_only", "archived"].map((value) => (
                <option key={value} value={value}>
                  {statusLabel(value)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-xs text-muted-foreground">{statusLabel(resource.reading_status)}</span>
        )}
        {resource.reading_status === "reading" && (
          <span className="font-mono text-[10px] text-muted-foreground">{resource.reading_progress}%</span>
        )}
      </div>
    </article>
  )
}
