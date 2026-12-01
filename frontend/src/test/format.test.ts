import { describe, expect, it } from "vitest"
import { formatAuthors, originLabel, snippetParts, statusLabel } from "@/lib/format"

describe("library formatting", () => {
  it("names reading statuses in the interface language", () => {
    expect(statusLabel("to_read")).toBe("To read")
    expect(statusLabel("reference_only")).toBe("Reference")
  })

  it("shortens long author lists", () => {
    expect(formatAuthors(["Ada Lovelace"])).toBe("Ada Lovelace")
    expect(formatAuthors(["A", "B", "C", "D"], 2)).toBe("A, B +2")
    expect(formatAuthors([])).toBe("Unknown author")
  })

  it("keeps retrieved metadata distinct from what you typed", () => {
    expect(originLabel("crossref")).toBe("Crossref")
    expect(originLabel("manual")).toBe("Entered by you")
  })

  it("splits search snippets without treating the text as HTML", () => {
    expect(snippetParts("before [[ECMP]] after")).toEqual([
      { text: "before ", mark: false },
      { text: "ECMP", mark: true },
      { text: " after", mark: false },
    ])
  })
})
