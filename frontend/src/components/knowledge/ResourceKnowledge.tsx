import { useEffect, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"
import type { DictionarySummary, NoteSummary, ResourceKnowledge } from "@/types"

export function ResourceKnowledgePanel({ resourceId }: { resourceId: string }) {
  const [knowledge, setKnowledge] = useState<ResourceKnowledge | null>(null)
  const [notes, setNotes] = useState<NoteSummary[]>([])
  const [terms, setTerms] = useState<DictionarySummary[]>([])
  const [noteId, setNoteId] = useState("")
  const [termId, setTermId] = useState("")
  const [relation, setRelation] = useState("discusses")

  function reload() {
    api.resourceKnowledge(resourceId).then(setKnowledge).catch(() => setKnowledge({ notes: [], concepts: [] }))
  }

  useEffect(() => {
    reload()
    api.notes({ limit: 200 }).then((page) => setNotes(page.items)).catch(() => undefined)
    api.dictionary({ limit: 200 }).then((page) => setTerms(page.items)).catch(() => undefined)
  }, [resourceId])

  async function attachNote() {
    if (!noteId) return
    try {
      const note = await api.note(noteId)
      if (note.links.some((link) => link.target_type === "resource" && link.target_id === resourceId)) return
      await api.updateNote(noteId, {
        links: [
          ...note.links.map((link) => ({ target_type: link.target_type, target_id: link.target_id, page_label: link.page_label })),
          { target_type: "resource", target_id: resourceId },
        ],
      })
      setNoteId("")
      reload()
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "The note was not attached.")
    }
  }

  async function attachTerm() {
    if (!termId) return
    try {
      const term = await api.term(termId)
      if (!term.resources.some((item) => item.resource_id === resourceId)) {
        await api.updateTerm(termId, {
          resources: [
            ...term.resources.map((item) => ({ resource_id: item.resource_id, relation_type: item.relation_type })),
            { resource_id: resourceId, relation_type: relation },
          ],
        })
      }
      setTermId("")
      reload()
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "The term was not attached.")
    }
  }

  return (
    <section>
      <h2 className="font-serif text-2xl">Connected knowledge</h2>
      <p className="mt-1 text-sm text-muted-foreground">Independent notes and dictionary terms. The reading fields above stay on this paper.</p>
      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        <div>
          <h3 className="text-sm text-muted-foreground">Notes</h3>
          <ul className="mt-2 space-y-1">
            {(knowledge?.notes ?? []).map((note) => (
              <li key={note.id}><Link to={`/notes/${note.id}`} className="text-sm text-primary underline-offset-2 hover:underline">{note.title}</Link></li>
            ))}
            {knowledge && knowledge.notes.length === 0 && <li className="text-sm text-muted-foreground">No notes yet.</li>}
          </ul>
          <div className="mt-2 flex flex-col gap-2">
            <Link to={`/notes/new?resource=${resourceId}`} className="text-sm text-primary">New note about this paper</Link>
            <div className="flex gap-2">
              <select value={noteId} onChange={(event) => setNoteId(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm">
                <option value="">Attach an existing note</option>
                {notes.map((note) => <option key={note.id} value={note.id}>{note.title}</option>)}
              </select>
              <Button size="sm" variant="outline" disabled={!noteId} onClick={() => void attachNote()}>Attach</Button>
            </div>
          </div>
        </div>
        <div>
          <h3 className="text-sm text-muted-foreground">Concepts</h3>
          <ul className="mt-2 space-y-1">
            {(knowledge?.concepts ?? []).map((concept) => (
              <li key={concept.id} className="text-sm">
                <Link to={`/dictionary/${concept.id}`} className="text-primary underline-offset-2 hover:underline">{concept.term}</Link>
                <span className="text-muted-foreground"> · {concept.relation_type}</span>
              </li>
            ))}
            {knowledge && knowledge.concepts.length === 0 && <li className="text-sm text-muted-foreground">No concepts yet.</li>}
          </ul>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <select value={termId} onChange={(event) => setTermId(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="">Link a term</option>
              {terms.map((term) => <option key={term.id} value={term.id}>{term.term}</option>)}
            </select>
            <select value={relation} onChange={(event) => setRelation(event.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="discusses">Discusses</option>
              <option value="introduces">Introduces</option>
            </select>
            <Button size="sm" variant="outline" disabled={!termId} onClick={() => void attachTerm()}>Link</Button>
          </div>
        </div>
      </div>
    </section>
  )
}
