import { Menu, Search } from "lucide-react"
import { useEffect, useState } from "react"
import { Outlet, useNavigate } from "react-router"
import { toast } from "sonner"
import { CommandPalette } from "@/components/shell/CommandPalette"
import { SidebarNav } from "@/components/shell/Sidebar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { api } from "@/lib/api"

export function AppShell() {
  const navigate = useNavigate()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    api.health().then(() => setOffline(false)).catch(() => setOffline(true))
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const meta = event.metaKey || event.ctrlKey
      if (meta && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setPaletteOpen(true)
      }
      if (meta && event.key.toLowerCase() === "n") {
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
            className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-card/80 px-3 text-left text-sm text-muted-foreground shadow-[inset_0_1px_0_0_color-mix(in_srgb,white_6%,transparent)] transition-colors duration-150 hover:border-primary/50 hover:text-foreground md:max-w-xl"
          >
            <Search className="size-4 shrink-0" />
            <span className="truncate">Search papers, authors, notes…</span>
            <kbd className="ml-auto hidden rounded border border-border bg-background px-1.5 py-0.5 font-mono text-xs tracking-wide text-muted-foreground sm:inline">Ctrl K</kbd>
          </button>
          <Button size="sm" onClick={() => navigate("/library/new")}>
            Add
          </Button>
        </header>
        {offline && (
          <div className="border-b border-destructive/30 bg-destructive/10 px-6 py-2 text-sm text-destructive">
            The API is not responding on this machine.
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-72 bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav onNavigate={() => setNavOpen(false)} />
        </SheetContent>
      </Sheet>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  )
}
