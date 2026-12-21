import { useEffect, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError } from "@/lib/api"
import type { Project, ResourceSummary } from "@/types"

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [resources, setResources] = useState<ResourceSummary[]>([])
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    const [nextProjects, page] = await Promise.all([api.projects(), api.resources({ limit: 100 })])
    setProjects(nextProjects)
    setResources(page.items)
  }

  useEffect(() => {
    reload().catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : "Projects could not be loaded."))
  }, [])

  async function create() {
    if (!name.trim()) return
    try {
      await api.createProject({ name: name.trim(), description })
      setName("")
      setDescription("")
      await reload()
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "Could not create the project")
    }
  }

  return (
    <div>
      <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">Work</p>
      <h1 className="mt-2 font-serif text-4xl tracking-tight">Projects</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        A project is a question you are pursuing. Resources stay in the library and can belong to several projects.
      </p>
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      <form className="mt-6 max-w-lg space-y-3" onSubmit={(event) => { event.preventDefault(); void create() }}>
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Project name" aria-label="Project name" />
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What are you trying to find out?" rows={3} />
        <Button type="submit">Create project</Button>
      </form>
      <div className="mt-10 space-y-8">
        {projects.length === 0 && <p className="text-sm text-muted-foreground">No projects yet. Name the question first, then attach the papers that belong to it.</p>}
        {projects.map((project) => (
          <ProjectBlock key={project.id} project={project} resources={resources} onChange={() => void reload()} />
        ))}
      </div>
    </div>
  )
}

function ProjectBlock({
  project,
  resources,
  onChange,
}: {
  project: Project
  resources: ResourceSummary[]
  onChange: () => void
}) {
  const [resourceId, setResourceId] = useState("")
  const members = resources.filter((resource) => project.resource_ids.includes(resource.id))
  return (
    <section data-entity="project" className="entity-row border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl">{project.name}</h2>
          <Link to={`/graph?focus_type=project&focus_id=${project.id}&depth=1`} className="text-sm text-primary">Open in the graph</Link>
          {project.description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{project.description}</p>}
        </div>
        <div className="flex items-center gap-2">
          <select
            className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
            value={project.status}
            onChange={(event) => void api.updateProject(project.id, { status: event.target.value }).then(onChange)}
          >
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
          </select>
          <Button variant="ghost" size="sm" onClick={() => void api.deleteProject(project.id).then(onChange)}>Delete</Button>
        </div>
      </div>
      <ul className="mt-3 space-y-1">
        {members.map((resource) => (
          <li key={resource.id} className="flex items-center justify-between gap-3 text-sm">
            <Link to={`/library/${resource.id}`} className="hover:text-primary">{resource.title}</Link>
            <button type="button" className="text-xs text-muted-foreground" onClick={() => void api.removeProjectResource(project.id, resource.id).then(onChange)}>Remove</button>
          </li>
        ))}
        {members.length === 0 && <li className="text-sm text-muted-foreground">No resources assigned.</li>}
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(event) => {
        event.preventDefault()
        if (!resourceId) return
        void api.addProjectResource(project.id, resourceId).then(onChange)
      }}>
        <select className="h-8 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm" value={resourceId} onChange={(event) => setResourceId(event.target.value)} aria-label={`Add a resource to ${project.name}`}>
          <option value="">Add a resource…</option>
          {resources.filter((resource) => !project.resource_ids.includes(resource.id)).map((resource) => (
            <option key={resource.id} value={resource.id}>{resource.title}</option>
          ))}
        </select>
        <Button type="submit" size="sm" variant="outline">Add</Button>
      </form>
    </section>
  )
}
