import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"
import { GraphPanel } from "@/components/graph/GraphPanel"
import type { GraphEdge, GraphNode } from "@/types"

const paper: GraphNode = {
  id: "resource:p1",
  entity_type: "resource",
  entity_id: "p1",
  title: "Falcon",
  href: "/library/p1",
  subtitle: "NSDI",
  year: 2024,
  citation_count: null,
  citation_known: false,
  year_known: true,
  size: 52,
  opacity: 1,
  shape: "circle",
}

const cites: GraphEdge = {
  id: "rel/1",
  source: "resource:p1",
  target: "resource:p2",
  source_title: "Falcon",
  target_title: "CONGA",
  relation_type: "cites",
  label: "Cites",
  description: "Section 2",
  reference: "The paper",
  directed: true,
  created_at: null,
  editable: true,
}

describe("graph side panel", () => {
  it("opens a node and links back to its record", () => {
    render(
      <MemoryRouter>
        <GraphPanel
          node={paper}
          edge={null}
          nodes={[paper]}
          edges={[cites]}
          focused={false}
          onFocus={() => undefined}
          onClearFocus={() => undefined}
          onCreate={async () => undefined}
          onUpdate={async () => undefined}
          onDelete={async () => undefined}
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole("heading", { name: "Falcon" })).toBeInTheDocument()
    expect(screen.getByText(/Citation count unknown/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Open record" })).toHaveAttribute("href", "/library/p1")
    expect(screen.getByText(/Cites: CONGA/)).toBeInTheDocument()
  })

  it("shows an edge and asks before removing it", async () => {
    const onDelete = vi.fn(async () => undefined)
    render(
      <MemoryRouter>
        <GraphPanel
          node={null}
          edge={cites}
          nodes={[paper]}
          edges={[cites]}
          focused={false}
          onFocus={() => undefined}
          onClearFocus={() => undefined}
          onCreate={async () => undefined}
          onUpdate={async () => undefined}
          onDelete={onDelete}
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole("heading", { name: "Cites" })).toBeInTheDocument()
    expect(screen.getByDisplayValue("Section 2")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Remove relationship" }))
    await userEvent.click(screen.getByRole("button", { name: "Confirm remove" }))
    expect(onDelete).toHaveBeenCalledOnce()
  })
})
