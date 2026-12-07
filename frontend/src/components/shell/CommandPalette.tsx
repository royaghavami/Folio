import { EntityIndicator } from "@/components/knowledge/EntityIndicator"
import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { api, ApiError } from "@/lib/api"
import { entityKind, entityPath, statusLabel } from "@/lib/format"
import type { SearchHit } from "@/types"

export function CommandPalette({
  open,
  onOpenChange,
  onCapture,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCapture?: (mode: "note" | "term") => void
}) {
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<SearchHit[]>([])

  useEffect(() => {
    if (!open) {
      setQuery("")
      setHits([])
      return
    }
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setHits([])
      return
    }
    const handle = window.setTimeout(() => {
      api.search(trimmed).then((result) => setHits(result.items)).catch(() => setHits([]))
    }, 160)
    return () => window.clearTimeout(handle)
  }, [query, open])

  function go(path: string) {
    onOpenChange(false)
    navigate(path)
  }

  async function backup() {
    onOpenChange(false)
    try {
      const result = await api.backup()
      toast.success("Backup written", {
        description: result.filename,
        action: {
          label: "Download",
          onClick: () => {
            window.location.href = `/api/maintenance/backups/${result.filename}`
          },
        },
      })
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Backup failed")
    }
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search Folio" description="Jump or search">
      <Command shouldFilter={false} label="Search Folio">
      <p className="px-3 pt-3 font-serif text-lg leading-none">Search</p>
      <CommandInput placeholder="Search the library or jump…" value={query} onValueChange={setQuery} />
      <CommandList>
        <CommandEmpty>Nothing matches yet.</CommandEmpty>
        {(["resource", "note", "dictionary"] as const).map((kind) => {
          const group = hits.filter((hit) => (hit.entity_type || "resource") === kind)
          if (group.length === 0) return null
          return (
            <CommandGroup key={kind} heading={kind === "resource" ? "Papers" : kind === "note" ? "Notes" : "Dictionary"}>
              {group.map((hit) => (
                <CommandItem key={`${hit.entity_type}:${hit.entity_id}`} value={`${hit.title} ${hit.entity_id}`} onSelect={() => go(entityPath(hit.entity_type, hit.entity_id))}>
                  <EntityIndicator type={hit.entity_type} /><span className="truncate">{hit.title}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {hit.reading_status ? statusLabel(hit.reading_status) : entityKind(hit.entity_type)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )
        })}
        {query.trim().length < 2 && (
        <CommandGroup heading="Go">
          <CommandItem onSelect={() => go("/")}>Dashboard</CommandItem>
          <CommandItem onSelect={() => go("/library")}>Library</CommandItem>
          <CommandItem onSelect={() => go("/library/new")}>Add a resource</CommandItem>
          <CommandItem onSelect={() => go("/collections")}>Collections</CommandItem>
          <CommandItem onSelect={() => go("/projects")}>Projects</CommandItem>
          <CommandItem onSelect={() => go("/notes")}>Notes</CommandItem>
          <CommandItem onSelect={() => go("/notes/new")}>New note</CommandItem>
          <CommandItem onSelect={() => { onOpenChange(false); onCapture?.("note") }}>Quick note</CommandItem>
          <CommandItem onSelect={() => go("/dictionary")}>Dictionary</CommandItem>
          <CommandItem onSelect={() => go("/graph")}>Knowledge graph</CommandItem>
          <CommandItem onSelect={() => { onOpenChange(false); onCapture?.("term") }}>Quick term</CommandItem>
          <CommandItem onSelect={() => go("/search")}>Search page</CommandItem>
          <CommandItem onSelect={() => void backup()}>Back up the database</CommandItem>
        </CommandGroup>
        )}
      </CommandList>
      </Command>
    </CommandDialog>
  )
}
