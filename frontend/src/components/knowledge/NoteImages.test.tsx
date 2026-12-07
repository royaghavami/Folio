import { useState } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { NoteImages } from "./NoteImages"
import { api } from "@/lib/api"

vi.mock("@/lib/api", () => ({ api: { uploadNoteImage: vi.fn() } }))
const url = `/api/note-images/${"a".repeat(64)}.png`

function Editor({ initial = "Existing text" }) {
  const [body, setBody] = useState(initial)
  const [uploading, setUploading] = useState(false)
  return <><NoteImages body={body} setBody={setBody} uploading={uploading} setUploading={setUploading} /><textarea aria-label="Body" value={body} onChange={(event) => setBody(event.target.value)} /></>
}

afterEach(() => { cleanup(); vi.resetAllMocks() })

describe("Note images", () => {
  it("uploads multiple figures, preserves text, previews them, and removes an image reference", async () => {
    const user = userEvent.setup()
    vi.mocked(api.uploadNoteImage).mockImplementation(async (file) => ({ url, filename: file.name }))
    render(<Editor />)
    await user.upload(screen.getByLabelText("Upload images"), [new File(["image"], "first.png", { type: "image/png" }), new File(["image"], "second.png", { type: "image/png" })])
    await screen.findByAltText("second.png")
    expect(screen.getByAltText("first.png")).toHaveAttribute("src", url)
    expect(screen.getByLabelText("Body")).toHaveValue(`Existing text\n\n![first.png](${url})\n\n\n![second.png](${url})\n`)
    await user.click(screen.getAllByRole("button", { name: "Remove from note" })[0])
    expect(screen.queryByAltText("first.png")).not.toBeInTheDocument()
    expect(screen.getByAltText("second.png")).toBeInTheDocument()
  })

  it("shows stored figures when reopening and keeps text on upload failure", async () => {
    const user = userEvent.setup()
    vi.mocked(api.uploadNoteImage).mockRejectedValue(new Error("Upload failed"))
    const initial = `Saved note\n![Saved figure](${url})`
    render(<Editor initial={initial} />)
    expect(screen.getByAltText("Saved figure")).toHaveAttribute("src", url)
    await user.upload(screen.getByLabelText("Upload images"), new File(["bad"], "bad.png", { type: "image/png" }))
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Upload failed"))
    expect(screen.getByLabelText("Body")).toHaveValue(initial)
    expect(screen.getByLabelText("Upload images")).toBeEnabled()
  })
})
