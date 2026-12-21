import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router"
import { toast } from "sonner"
import { ResourceRow } from "@/components/library/ResourceRow"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"
import type { Dashboard } from "@/types"

export function DashboardPage() {
  const navigate = useNavigate()
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.dashboard().then(setData).catch((reason: unknown) => {
      setError(reason instanceof ApiError ? reason.message : "The desk could not be loaded.")
    })
  }, [])

  async function backup() {
    try {
      const result = await api.backup()
      toast.success("Backup written", { description: result.filename })
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "Backup failed")
    }
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!data) return <p className="text-sm text-muted-foreground">Opening the desk…</p>

  const { counts, progress } = data
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.16em] text-muted-foreground uppercase">Today</p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight">The reading desk</h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {counts.resources} in the library · {counts.to_read} to read · {counts.reading} in progress · {counts.read} finished
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void backup()}>Back up</Button>
          <Button onClick={() => navigate("/library/new")}>Add a resource</Button>
        </div>
      </div>

      {counts.resources === 0 && (
        <section aria-label="Get started with Folio" className="mt-8 border-t border-border pt-6">
          <h2 className="font-serif text-2xl tracking-tight">Start with one research question</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Folio keeps a paper, the note you wrote about it, and the term it introduced in one local library. Add the first paper, then connect the rest.
          </p>
          <ol className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <li><Link className="text-primary underline-offset-4 hover:underline" to="/library/new">1. Add a paper or PDF</Link></li>
            <li><Link className="text-primary underline-offset-4 hover:underline" to="/notes/new">2. Write a linked research note</Link></li>
            <li><Link className="text-primary underline-offset-4 hover:underline" to="/dictionary/new">3. Define an important term</Link></li>
            <li><Link className="text-primary underline-offset-4 hover:underline" to="/graph">4. Open the knowledge graph</Link></li>
          </ol>
        </section>
      )}

      <div className="mt-8 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full bg-primary transition-all"
          style={{ width: `${progress.reading_count ? progress.mean_progress : counts.resources ? Math.round((counts.read / Math.max(counts.resources, 1)) * 100) : 0}%` }}
        />
      </div>
      <p className="mt-2 font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase">
        {progress.reading_count
          ? `${progress.mean_progress}% through what you're reading now`
          : `${progress.finished} finished · ${progress.queue} waiting`}
      </p>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.8fr)]">
        <div className="space-y-10">
          <section>
            <SectionTitle title="To read" href="/library?status=to_read" />
            {data.to_read.length === 0 ? (
              <Empty>The queue is empty. Add a DOI, a PDF, or a file you already have.</Empty>
            ) : (
              data.to_read.map((resource) => <ResourceRow key={resource.id} resource={resource} />)
            )}
          </section>
          <section>
            <SectionTitle title="In progress" href="/library?status=reading" />
            {data.reading.length === 0 ? (
              <Empty>Nothing is marked as reading.</Empty>
            ) : (
              data.reading.map((resource) => <ResourceRow key={resource.id} resource={resource} />)
            )}
          </section>
        </div>
        <div className="space-y-10">
          <section>
            <SectionTitle title="Recently added" href="/library" />
            {data.recent.length === 0 ? (
              <Empty>Your library starts when the first reference lands.</Empty>
            ) : (
              <ul className="space-y-3">
                {data.recent.map((resource) => (
                  <li key={resource.id}>
                    <Link to={`/library/${resource.id}`} className="text-sm hover:text-primary">
                      {resource.title}
                    </Link>
                    <div className="text-xs text-muted-foreground">{resource.year ?? "Year unknown"}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <SectionTitle title="Active projects" href="/projects" />
            {data.projects.length === 0 ? (
              <Empty>Projects group a question you are actually working on.</Empty>
            ) : (
              <ul className="space-y-3">
                {data.projects.map((project) => (
                  <li key={project.id}>
                    <Link to="/projects" className="text-sm hover:text-primary">{project.name}</Link>
                    <div className="text-xs text-muted-foreground">{project.resource_ids.length} resources</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function SectionTitle({ title, href }: { title: string; href: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <h2 className="font-serif text-2xl tracking-tight">{title}</h2>
      <Link to={href} className="text-xs text-muted-foreground hover:text-primary">Open</Link>
    </div>
  )
}

function Empty({ children }: { children: string }) {
  return <p className="border-t border-border/70 py-4 text-sm text-muted-foreground">{children}</p>
}
