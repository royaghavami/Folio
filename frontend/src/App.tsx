import { BrowserRouter, Route, Routes } from "react-router"
import { AppShell } from "@/components/shell/AppShell"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { CollectionsPage } from "@/pages/CollectionsPage"
import { DashboardPage } from "@/pages/DashboardPage"
import { LibraryPage } from "@/pages/LibraryPage"
import { ProjectsPage } from "@/pages/ProjectsPage"
import { ResourceDetailPage } from "@/pages/ResourceDetailPage"
import { ResourceNewPage } from "@/pages/ResourceNewPage"
import { SearchPage } from "@/pages/SearchPage"

export default function App() {
  return (
    <TooltipProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="library" element={<LibraryPage />} />
            <Route path="library/new" element={<ResourceNewPage />} />
            <Route path="library/:resourceId" element={<ResourceDetailPage />} />
            <Route path="collections" element={<CollectionsPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="search" element={<SearchPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster />
    </TooltipProvider>
  )
}
