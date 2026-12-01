import { READING_STATUSES, type ReadingStatus } from "@/types"
import { cn } from "@/lib/utils"

export function StatusPicker({
  value,
  onChange,
  disabled,
}: {
  value: ReadingStatus
  onChange: (value: ReadingStatus) => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Reading status">
      {READING_STATUSES.map((status) => (
        <button
          key={status.value}
          type="button"
          disabled={disabled}
          aria-pressed={value === status.value}
          onClick={() => onChange(status.value)}
          className={cn(
            "rounded-full border px-2.5 py-1 text-xs transition-colors",
            value === status.value
              ? "border-primary/50 bg-primary/15 text-primary"
              : "border-border text-muted-foreground hover:border-primary/30 hover:text-foreground",
          )}
        >
          {status.label}
        </button>
      ))}
    </div>
  )
}
