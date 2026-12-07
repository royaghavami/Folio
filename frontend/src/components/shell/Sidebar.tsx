import { BookMarked, Library, FolderTree, LayoutDashboard, Network, NotebookPen, Waypoints } from "lucide-react"
import { NavLink } from "react-router"
import { useId } from "react"
import { useTheme } from "@/lib/theme"
import { cn } from "@/lib/utils"

const items = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/library", entity: "resource", label: "Library", icon: Library, end: false },
  { to: "/collections", label: "Collections", icon: FolderTree, end: false },
  { to: "/projects", entity: "project", label: "Projects", icon: Waypoints, end: false },
  { to: "/notes", entity: "note", label: "Notes", icon: NotebookPen, end: false },
  { to: "/dictionary", entity: "dictionary_entry", label: "Dictionary", icon: BookMarked, end: false },
  { to: "/graph", entity: "connection", label: "Graph", icon: Network, end: false },
]

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { theme, setTheme } = useTheme()
  const appearanceId = useId()
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-6">
        <div className="font-serif text-[1.7rem] leading-none tracking-tight italic">Folio</div>
        <div className="mt-2 font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">
          Research desk
        </div>
      </div>
      <nav className="flex flex-col gap-1 px-2">
        {items.map((item) => (
          <NavLink
            key={item.to}
            data-entity={"entity" in item ? item.entity : undefined}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "entity-nav flex items-center gap-3 rounded-md px-2.5 py-2.5 text-sm text-muted-foreground transition-colors duration-150",
                isActive
                  ? "bg-sidebar-accent text-foreground"
                  : "hover:bg-sidebar-accent/80 hover:text-foreground",
              )
            }
          >
            <item.icon className="entity-icon size-[18px] shrink-0" />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto px-4 pt-6">
        <label className="block text-xs text-muted-foreground" htmlFor={appearanceId}>Appearance</label>
        <select id={appearanceId} value={theme} onChange={(event) => setTheme(event.target.value as "dark" | "light")} className="mt-2 h-9 w-full rounded-md border border-input px-2 text-sm">
          <option value="dark">Dark mode</option>
          <option value="light">Light mode</option>
        </select>
      </div>
      <div className="px-4 py-4 font-mono text-xs leading-relaxed text-muted-foreground">
        Local library. Nothing leaves this machine unless you ask for metadata.
      </div>
    </div>
  )
}
