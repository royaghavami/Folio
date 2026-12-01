import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { StatusPicker } from "@/components/library/StatusPicker"

describe("StatusPicker", () => {
  it("changes reading status without opening an edit form", async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<StatusPicker value="to_read" onChange={onChange} />)
    await user.click(screen.getByRole("button", { name: "Reading" }))
    expect(onChange).toHaveBeenCalledWith("reading")
    expect(screen.getByRole("button", { name: "To read" })).toHaveAttribute("aria-pressed", "true")
  })
})
