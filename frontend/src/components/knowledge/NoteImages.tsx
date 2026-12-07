import { useState, type Dispatch, type SetStateAction } from "react"
import { api } from "@/lib/api"
import { Button } from "@/components/ui/button"

type Props = {
  body: string
  setBody: Dispatch<SetStateAction<string>>
  uploading: boolean
  setUploading: (value: boolean) => void
}

export function NoteImages({ body, setBody, uploading, setUploading }: Props) {
  const [errors, setErrors] = useState<string[]>([])
  const images = [...body.matchAll(/!\[([^\]\n]*)\]\((\/api\/note-images\/[a-f0-9]{64}\.(?:png|jpg|gif))\)/g)]

  async function upload(files: File[]) {
    setErrors([])
    setUploading(true)
    try {
      for (const file of files) {
        try {
          if (file.size > 10 * 1024 * 1024) throw new Error("Maximum image size is 10 MB.")
          const image = await api.uploadNoteImage(file)
          const caption = image.filename.replace(/[\[\]\\\r\n]/g, " ")
          setBody((current) => `${current}${current ? "\n\n" : ""}![${caption}](${image.url})\n`)
        } catch (reason) {
          setErrors((current) => [...current, `${file.name}: ${reason instanceof Error ? reason.message : "Upload failed. Try again."}`])
        }
      }
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-border bg-card/60 p-4" aria-labelledby="note-images-heading" aria-busy={uploading}>
      <h2 id="note-images-heading" className="read-heading">Images &amp; figures</h2>
      <p className="mt-1 text-sm text-muted-foreground">Upload images to include in your note. PNG, JPEG, or GIF, up to 10 MB each.</p>
      <label className="mt-3 block text-sm" htmlFor="note-images-upload">Upload images</label>
      <input
        id="note-images-upload"
        type="file"
        accept="image/png,image/jpeg,image/gif"
        multiple
        disabled={uploading}
        className="mt-2 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-primary-foreground disabled:opacity-50"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ""
          if (files.length) void upload(files)
        }}
      />
      {uploading && <p role="status" className="mt-2 text-sm text-muted-foreground">Uploading images…</p>}
      {errors.length > 0 && <div role="alert" className="mt-2 text-sm text-destructive">{errors.map((error, index) => <p key={index}>{error}</p>)}</div>}
      {images.length === 0 && !uploading && <p className="mt-3 text-sm text-muted-foreground">Your uploaded images will appear here while you write.</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {images.map((match, index) => (
          <figure key={`${match[2]}-${index}`} className="min-w-0 rounded-lg border border-border p-2">
            <a href={match[2]} target="_blank" rel="noreferrer" aria-label={`Open ${match[1] || "figure"} full size`}>
              <img src={match[2]} alt={match[1] || "Uploaded figure"} className="h-48 w-full rounded-md object-contain" />
            </a>
            <figcaption className="mt-2 break-words text-sm text-muted-foreground">{match[1]}</figcaption>
            <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={() => setBody((current) => current.replace(match[0], ""))}>Remove from note</Button>
          </figure>
        ))}
      </div>
    </section>
  )
}
