import { useRef, useState } from "react"
import { MarkdownView } from "@/components/markdown/MarkdownView"

function applyWrap(value: string, start: number, end: number, before: string, after: string) {
  const selected = value.slice(start, end)
  const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`
  const cursor = start + before.length + selected.length + after.length
  return { next, cursor }
}

export function MarkdownEditor({
  value,
  onChange,
  onSelection,
}: {
  value: string
  onChange: (value: string) => void
  onSelection?: (text: string) => void
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [preview, setPreview] = useState(false)

  function mutate(before: string, after = before) {
    const node = area.current
    if (!node) return
    const { next, cursor } = applyWrap(value, node.selectionStart, node.selectionEnd, before, after)
    onChange(next)
    requestAnimationFrame(() => {
      node.focus()
      node.setSelectionRange(cursor, cursor)
    })
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    const meta = event.metaKey || event.ctrlKey
    if (!meta) return
    const key = event.key.toLowerCase()
    if (key === "b") {
      event.preventDefault()
      mutate("**")
    } else if (key === "i") {
      event.preventDefault()
      mutate("*")
    } else if (key === "e") {
      event.preventDefault()
      mutate("`")
    } else if (key === "k") {
      event.preventDefault()
      mutate("[", "](https://)")
    }
  }

  const tools = [
    ["Heading", () => mutate("\n## ", "\n")],
    ["Bold", () => mutate("**")],
    ["Italic", () => mutate("*")],
    ["List", () => mutate("\n- ", "")],
    ["Task", () => mutate("\n- [ ] ", "")],
    ["Link", () => mutate("[", "](https://)")],
    ["Code", () => mutate("\n```\n", "\n```\n")],
    ["Table", () => mutate("\n| Column | Column |\n| --- | --- |\n|  |  |\n", "")],
    ["Math", () => mutate("$$", "$$")],
  ] as const

  return (
    <div className="rounded-xl border border-border bg-card/60">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-2">
        {tools.map(([label, action]) => (
          <button
            key={label}
            type="button"
            onClick={action}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPreview((current) => !current)}
          className="ml-auto rounded-md px-2 py-1 text-xs text-primary hover:bg-primary/10"
        >
          {preview ? "Edit" : "Preview"}
        </button>
      </div>
      {preview ? (
        <div className="min-h-80 px-5 py-4">
          <MarkdownView body={value} />
        </div>
      ) : (
        <textarea
          ref={area}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onMouseUp={(event) => onSelection?.(event.currentTarget.value.slice(event.currentTarget.selectionStart, event.currentTarget.selectionEnd))}
          onKeyUp={(event) => onSelection?.(event.currentTarget.value.slice(event.currentTarget.selectionStart, event.currentTarget.selectionEnd))}
          placeholder="Write in Markdown. Ctrl+B bold, Ctrl+I italic, Ctrl+K link, Ctrl+E code."
          className="min-h-[28rem] w-full resize-y bg-transparent px-5 py-4 text-[17px] leading-[1.7] outline-none placeholder:text-muted-foreground"
        />
      )}
    </div>
  )
}
