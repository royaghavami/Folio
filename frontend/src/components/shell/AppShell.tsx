import { EntityIndicator } from "@/components/knowledge/EntityIndicator"
import { Menu, Search } from "lucide-react"
import { useEffect, useState } from "react"
import { Outlet, useLocation, useNavigate } from "react-router"
import { toast } from "sonner"
import { QuickCapture } from "@/components/knowledge/QuickCapture"
import { CommandPalette } from "@/components/shell/CommandPalette"
import { SidebarNav } from "@/components/shell/Sidebar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { api } from "@/lib/api"

export function AppShell() {
  const navigate = useNavigate()
  const location = useLocation()
  const section = location.pathname.split("/")[1]
  const entity = ({ library: "resource", notes: "note", dictionary: "dictionary_entry", projects: "project", graph: "connection" } as Record<string, string>)[section]
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [capture, setCapture] = useState<"note" | "term" | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    api.health().then(() => setOffline(false)).catch(() => setOffline(true))
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const meta = event.metaKey || event.ctrlKey
      const target = event.target
      const typing = target instanceof HTMLElement && (target.closest("input, textarea, [contenteditable='true']") !== null)
      if (meta && event.key.toLowerCase() === "k" && !typing) {
        event.preventDefault()
        setPaletteOpen(true)
      }
      if (meta && !event.shiftKey && event.key.toLowerCase() === "n" && !typing) {
        event.preventDefault()
        navigate("/library/new")
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [navigate])

  useEffect(() => {
    if (offline) toast.error("Folio can't reach its local API. Start the backend and refresh.")
  }, [offline])

  return (
    <div className="flex min-h-svh bg-background text-foreground">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 border-r border-sidebar-border bg-sidebar md:block">
        <SidebarNav />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/80 bg-background/90 px-3 py-2 backdrop-blur md:px-6">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setNavOpen(true)} aria-label="Open navigation">
            <Menu />
          </Button>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-card/80 px-3 text-left text-sm text-muted-foreground shadow-[inset_0_1px_0_0_color-mix(in_srgb,var(--foreground)_6%,transparent)] transition-colors duration-150 hover:border-primary/50 hover:text-foreground md:max-w-xl"
          >
            <Search className="size-4 shrink-0" />
            <span className="truncate">Search papers, authors, notes…</span>
            <kbd className="ml-auto hidden rounded border border-border bg-background px-1.5 py-0.5 font-mono text-xs tracking-wide text-muted-foreground sm:inline">Ctrl K</kbd>
          </button>
          <div className="relative">
            <Button size="sm" onClick={() => setAddOpen((open) => !open)} aria-expanded={addOpen}>
              Add
            </Button>
            {addOpen && (
              <div className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-border bg-popover p-1 shadow-lg">
                <button type="button" className="block w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => { setAddOpen(false); navigate("/library/new") }}>Paper</button>
                <button type="button" className="block w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => { setAddOpen(false); setCapture("note") }}>Note</button>
                <button type="button" className="block w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => { setAddOpen(false); setCapture("term") }}>Term</button>
              </div>
            )}
          </div>
        </header>
        {offline && (
          <div className="border-b border-destructive/30 bg-destructive/10 px-6 py-2 text-sm text-destructive">
            The API is not responding on this machine.
          </div>
        )}
        <main className={location.pathname === "/graph" ? "min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8" : "mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8"}>
          {entity && section !== "graph" && <div className="mb-3"><EntityIndicator type={entity} /></div>}
          <Outlet />
        </main>
      </div>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-72 bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav onNavigate={() => setNavOpen(false)} />
        </SheetContent>
      </Sheet>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} onCapture={setCapture} />
      <QuickCapture mode={capture} onClose={() => setCapture(null)} />
    </div>
  )
}
