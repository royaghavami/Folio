import { Component, type ReactNode } from "react"
import { ThemeProvider } from "@/lib/theme"
import { BrowserRouter, Link, Route, Routes } from "react-router"
import { AppShell } from "@/components/shell/AppShell"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { CollectionsPage } from "@/pages/CollectionsPage"
import { DashboardPage } from "@/pages/DashboardPage"
import { LibraryPage } from "@/pages/LibraryPage"
import { ProjectsPage } from "@/pages/ProjectsPage"
import { ResourceDetailPage } from "@/pages/ResourceDetailPage"
import { ResourceNewPage } from "@/pages/ResourceNewPage"
import { DictionaryPage } from "@/pages/DictionaryPage"
import { GraphPage } from "@/pages/GraphPage"
import { NotePage } from "@/pages/NotePage"
import { NotesPage } from "@/pages/NotesPage"
import { SearchPage } from "@/pages/SearchPage"
import { TermPage } from "@/pages/TermPage"

export default function App() {
  return (
    <ThemeProvider><TooltipProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<PageBoundary><AppShell /></PageBoundary>}>
            <Route index element={<DashboardPage />} />
            <Route path="library" element={<LibraryPage />} />
            <Route path="library/new" element={<ResourceNewPage />} />
            <Route path="library/:resourceId" element={<ResourceDetailPage />} />
            <Route path="collections" element={<CollectionsPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="notes" element={<NotesPage />} />
            <Route path="notes/:noteId" element={<NotePage />} />
            <Route path="dictionary" element={<DictionaryPage />} />
            <Route path="dictionary/:entryId" element={<TermPage />} />
            <Route path="graph" element={<GraphPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster />
    </TooltipProvider></ThemeProvider>
  )
}

class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="mx-auto max-w-lg px-6 py-16">
          <h1 className="font-serif text-3xl">This page hit a problem</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            The rest of the library is still on disk. Reload this view and try again.
          </p>
          <Link to="/" className="mt-6 inline-block text-sm text-primary" onClick={() => this.setState({ failed: false })}>
            Back to the desk
          </Link>
        </div>
      )
    }
    return this.props.children
  }
}
