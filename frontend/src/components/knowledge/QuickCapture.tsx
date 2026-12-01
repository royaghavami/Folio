import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError } from "@/lib/api"

export function QuickCapture({
  mode,
  onClose,
  prefillTerm,
  noteId,
}: {
  mode: "note" | "term" | null
  onClose: () => void
  prefillTerm?: string
  noteId?: string
}) {
  const navigate = useNavigate()
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [term, setTerm] = useState(prefillTerm ?? "")
  const [definition, setDefinition] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (mode === "term") setTerm(prefillTerm ?? "")
    if (mode === "note") {
      setTitle("")
      setBody("")
    }
  }, [mode, prefillTerm])

  async function saveNote() {
    if (!title.trim()) return
    setBusy(true)
    try {
      const created = await api.createNote({ title: title.trim(), body, note_type: "general" })
      onClose()
      navigate(`/notes/${created.id}`)
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "The note was not saved.")
    } finally {
      setBusy(false)
    }
  }

  async function saveTerm() {
    if (!term.trim()) return
    setBusy(true)
    try {
      const created = await api.createTerm({ term: term.trim(), definition })
      if (noteId) {
        const note = await api.note(noteId)
        await api.updateNote(noteId, {
          links: [
            ...note.links.map((link) => ({
              target_type: link.target_type,
              target_id: link.target_id,
              page_label: link.page_label,
            })),
            { target_type: "dictionary_entry", target_id: created.id },
          ],
        })
      }
      onClose()
      navigate(`/dictionary/${created.id}`)
    } catch (reason) {
      toast.error(reason instanceof ApiError ? reason.message : "The term was not saved.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={mode !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "term" ? "New term" : "Quick note"}</DialogTitle>
        </DialogHeader>
        {mode === "note" && (
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void saveNote() }}>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title" autoFocus />
            <Textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="A sentence is enough." rows={5} />
            <Button type="submit" disabled={busy || !title.trim()}>Save note</Button>
          </form>
        )}
        {mode === "term" && (
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void saveTerm() }}>
            <Input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Term" autoFocus />
            <Textarea value={definition} onChange={(event) => setDefinition(event.target.value)} placeholder="Short definition. Optional." rows={4} />
            <Button type="submit" disabled={busy || !term.trim()}>Save term</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
