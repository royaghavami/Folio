import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import { useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { Link } from "react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api, ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { Collection, ResourceSummary } from "@/types"

export function CollectionsPage() {
  const [collections, setCollections] = useState<Collection[]>([])
  const [resources, setResources] = useState<ResourceSummary[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [dragging, setDragging] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  async function reload() {
    const [nextCollections, page] = await Promise.all([
      api.collections(),
      api.resources({ limit: 100, sort: "added" }),
    ])
    setCollections(nextCollections)
    setResources(page.items)
    setSelected((current) => current ?? nextCollections[0]?.id ?? null)
  }

  useEffect(() => {
    reload().catch((reason: unknown) => {
      setError(reason instanceof ApiError ? reason.message : "Collections could not be loaded.")
    })
  }, [])

  const selectedCollection = collections.find((item) => item.id === selected) ?? null
  const selectedResources = useMemo(() => {
    if (!selectedCollection) return []
    const ids = new Set(selectedCollection.resource_ids)
    return resources.filter((resource) => ids.has(resource.id))
  }, [resources, selectedCollection])

  async function createCollection(parentId?: string | null) {
    if (!name.trim()) return
    try {
      const created = await api.createCollection({ name: name.trim(), parent_id: parentId })
      setName("")
      await reload()
      setSelected(created.id)
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "Could not create the collection")
    }
  }

  async function onDragEnd(event: DragEndEvent) {
    setDragging(null)
    const data = event.active.data.current
    const over = event.over?.data.current
    if (!data || data.type !== "resource" || !over || over.type !== "collection") return
    const resourceId = String(data.resourceId)
    const to = String(over.collectionId)
    const from = data.fromCollectionId ? String(data.fromCollectionId) : null
    if (from === to) return
    try {
      await api.membership({
        resource_id: resourceId,
        to_collection_id: to,
        from_collection_id: from,
        mode: from ? "move" : "add",
      })
      const title = resources.find((item) => item.id === resourceId)?.title ?? "Resource"
      const target = collections.find((item) => item.id === to)?.name ?? "collection"
      toast.success(from ? `Moved to ${target}` : `Added to ${target}`, {
        description: title,
        action: {
          label: "Undo",
          onClick: () => {
            void (async () => {
              if (from) {
                await api.membership({
                  resource_id: resourceId,
                  to_collection_id: from,
                  from_collection_id: to,
                  mode: "move",
                })
              } else {
                await api.removeMembership(to, resourceId)
              }
              await reload()
            })()
          },
        },
      })
      await reload()
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "That drop did not stick")
    }
  }

  function onDragStart(event: DragStartEvent) {
    const title = event.active.data.current?.title
    setDragging(typeof title === "string" ? title : null)
  }

  async function reorder(collection: Collection, direction: -1 | 1) {
    const siblings = collections
      .filter((item) => item.parent_id === collection.parent_id)
      .sort((a, b) => a.position - b.position)
    const index = siblings.findIndex((item) => item.id === collection.id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= siblings.length) return
    const ordered = siblings.map((item) => item.id)
    const [moved] = ordered.splice(index, 1)
    if (!moved) return
    ordered.splice(target, 0, moved)
    try {
      await api.reorderCollections(collection.parent_id, ordered)
      await reload()
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "Order was not saved")
    }
  }

  const roots = collections.filter((item) => !item.parent_id).sort((a, b) => a.position - b.position)

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={(event) => void onDragEnd(event)}>
      <div>
        <p className="font-mono text-[10px] tracking-[0.22em] text-primary uppercase">Organize</p>
        <h1 className="mt-2 font-serif text-4xl tracking-tight">Collections</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          A reference can sit in more than one collection. Drag from the library tray to add it. Drag from the open collection onto another to move it.
        </p>
        {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
        <form className="mt-5 flex max-w-md gap-2" onSubmit={(event) => { event.preventDefault(); void createCollection(null) }}>
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="New collection" aria-label="New collection" />
          <Button type="submit">Create</Button>
        </form>
        <div className="mt-8 grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)_18rem]">
          <div className="space-y-1">
            {roots.map((collection) => (
              <CollectionNode
                key={collection.id}
                collection={collection}
                collections={collections}
                selected={selected}
                onSelect={setSelected}
                depth={0}
                onReorder={(item, direction) => void reorder(item, direction)}
              />
            ))}
            {collections.length === 0 && <p className="text-sm text-muted-foreground">No collections yet.</p>}
          </div>
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-serif text-2xl">{selectedCollection?.name ?? "Choose a collection"}</h2>
              {selectedCollection && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!name.trim()}
                    onClick={() => void createCollection(selectedCollection.id)}
                  >
                    Nest inside
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void api.deleteCollection(selectedCollection.id).then(reload)}>Delete</Button>
                </div>
              )}
            </div>
            {selectedResources.length === 0 && <p className="text-sm text-muted-foreground">Drop references here, or add them from the tray.</p>}
            <ul>
              {selectedResources.map((resource) => (
                <DraggableResource key={resource.id} resource={resource} fromCollectionId={selected} />
              ))}
            </ul>
          </section>
          <aside>
            <h2 className="font-serif text-xl">Library tray</h2>
            <p className="mt-1 text-xs text-muted-foreground">Drag onto a collection name. This adds, it does not remove the reference from anywhere else.</p>
            <ul className="mt-3">
              {resources.slice(0, 30).map((resource) => (
                <DraggableResource key={`tray-${resource.id}`} resource={resource} fromCollectionId={null} />
              ))}
            </ul>
          </aside>
        </div>
      </div>
      <DragOverlay>
        {dragging ? <div className="rounded-md border border-primary/40 bg-popover px-3 py-2 text-sm shadow-lg">{dragging}</div> : null}
      </DragOverlay>
    </DndContext>
  )
}

function CollectionNode({
  collection,
  collections,
  selected,
  onSelect,
  depth,
  onReorder,
}: {
  collection: Collection
  collections: Collection[]
  selected: string | null
  onSelect: (id: string) => void
  depth: number
  onReorder: (collection: Collection, direction: -1 | 1) => void
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `collection-${collection.id}`,
    data: { type: "collection", collectionId: collection.id },
  })
  const children = collections.filter((item) => item.parent_id === collection.id).sort((a, b) => a.position - b.position)
  return (
    <div>
      <div
        ref={setNodeRef}
        style={{ paddingLeft: 8 + depth * 14 }}
        className={cn(
          "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm",
          selected === collection.id ? "bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground",
          isOver && "ring-1 ring-primary",
        )}
      >
        <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => onSelect(collection.id)}>
        <span className="truncate">{collection.name}</span>
        </button>
        <span className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label={`Move ${collection.name} up`}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => onReorder(collection, -1)}
          >
            <ChevronUp className="size-4" />
          </button>
          <button
            type="button"
            aria-label={`Move ${collection.name} down`}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => onReorder(collection, 1)}
          >
            <ChevronDown className="size-4" />
          </button>
          <span className="w-5 text-right font-mono text-[10px]">{collection.resource_ids.length}</span>
        </span>
      </div>
      {children.map((child) => (
        <CollectionNode key={child.id} collection={child} collections={collections} selected={selected} onSelect={onSelect} depth={depth + 1} onReorder={onReorder} />
      ))}
    </div>
  )
}

function DraggableResource({ resource, fromCollectionId }: { resource: ResourceSummary; fromCollectionId: string | null }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${fromCollectionId ?? "tray"}:${resource.id}`,
    data: { type: "resource", resourceId: resource.id, fromCollectionId, title: resource.title },
  })
  return (
    <li ref={setNodeRef} className={cn("border-b border-border/70 py-2", isDragging && "opacity-40")}>
      <div className="flex items-start gap-2">
        <button type="button" className="mt-1 cursor-grab font-mono text-[10px] text-muted-foreground" aria-label={`Drag ${resource.title}`} {...listeners} {...attributes}>
          ::
        </button>
        <Link to={`/library/${resource.id}`} className="text-sm hover:text-primary">{resource.title}</Link>
      </div>
    </li>
  )
}
