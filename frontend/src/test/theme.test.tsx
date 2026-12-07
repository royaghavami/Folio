import { createPortal } from "react-dom"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ThemeProvider, themeKey, useTheme, useGraphPalette } from "@/lib/theme"
import { MemoryRouter, Link, Route, Routes } from "react-router"

function Controls() {
  const { theme, setTheme } = useTheme()
  const palette = useGraphPalette()
  return <><button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>Switch {theme}</button><output data-testid="canvas-color">{palette.background}</output>{createPortal(<p data-testid="portal">{theme}</p>, document.body)}</>
}

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); document.documentElement.removeAttribute("style") })

describe("Global appearance", () => {
  it("defaults to dark and updates root, portals, canvas tokens, navigation and a remounted app", async () => {
    const user = userEvent.setup()
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => Object.assign(document.createElement("div").style, { getPropertyValue: () => document.documentElement.classList.contains("light") ? "light-token" : "dark-token" }))
    const app = <ThemeProvider><MemoryRouter><Controls /><Link to="/notes">Notes</Link><Routes><Route path="/" element={<p>Dashboard</p>} /><Route path="/notes" element={<p>Note editor</p>} /></Routes></MemoryRouter></ThemeProvider>
    const view = render(app)
    expect(document.documentElement).toHaveClass("dark")
    await user.click(screen.getByRole("button", { name: "Switch dark" }))
    expect(document.documentElement).toHaveClass("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(screen.getByTestId("portal")).toHaveTextContent("light")
    expect(screen.getByTestId("canvas-color")).toHaveTextContent("light-token")
    expect(localStorage.getItem(themeKey)).toBe("light")
    await user.click(screen.getByRole("link", { name: "Notes" }))
    expect(screen.getByText("Note editor")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Switch light" })).toBeInTheDocument()
    view.unmount()
    render(app)
    expect(screen.getByRole("button", { name: "Switch light" })).toBeInTheDocument()
  })

  it("ignores invalid preferences and synchronizes another tab", () => {
    localStorage.setItem(themeKey, "system")
    render(<ThemeProvider><Controls /></ThemeProvider>)
    expect(document.documentElement).toHaveClass("dark")
    localStorage.setItem(themeKey, "light")
    fireEvent(window, new StorageEvent("storage", { key: themeKey, newValue: "light" }))
    expect(screen.getByTestId("portal")).toHaveTextContent("light")
  })

  it("still switches when local storage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Unavailable") })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Unavailable") })
    render(<ThemeProvider><Controls /></ThemeProvider>)
    await userEvent.click(screen.getByRole("button", { name: "Switch dark" }))
    expect(document.documentElement).toHaveClass("light")
  })
})
