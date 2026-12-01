import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { describe, expect, it } from "vitest"
import { CommandPalette } from "@/components/shell/CommandPalette"

describe("CommandPalette", () => {
  it("opens a search dialog instead of crashing", () => {
    render(
      <MemoryRouter>
        <CommandPalette open onOpenChange={() => undefined} />
      </MemoryRouter>,
    )
    expect(screen.getByPlaceholderText(/Search the library or jump/)).toBeInTheDocument()
    expect(screen.getByText("Add a resource")).toBeInTheDocument()
  })
})
