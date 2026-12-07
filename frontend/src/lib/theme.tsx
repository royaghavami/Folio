import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

export type Theme = "dark" | "light"
export const themeKey = "folio.appearance"

export function readTheme(): Theme {
  try { return localStorage.getItem(themeKey) === "light" ? "light" : "dark" } catch { return "dark" }
}

function applyTheme(theme: Theme) {
  document.documentElement.classList.remove("dark", "light")
  document.documentElement.classList.add(theme)
  document.documentElement.style.colorScheme = theme
}

const ThemeContext = createContext({ theme: "dark" as Theme, setTheme: (_theme: Theme) => {} })

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, updateTheme] = useState<Theme>(() => {
    const initial = readTheme()
    applyTheme(initial)
    return initial
  })
  function setTheme(next: Theme) {
    applyTheme(next)
    updateTheme(next)
    try { localStorage.setItem(themeKey, next) } catch { /* Still usable when storage is unavailable. */ }
  }
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== themeKey && event.key !== null) return
      const next = readTheme()
      applyTheme(next)
      updateTheme(next)
    }
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [])
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)

// WebGL and canvas cannot resolve CSS variables themselves. Read the same root tokens.
export function useGraphPalette() {
  const { theme } = useTheme()
  return useMemo(() => {
    const style = getComputedStyle(document.documentElement)
    const color = (token: string) => style.getPropertyValue(`--${token}`).trim()
    return {
      background: color("graph-background"), text: color("foreground"), border: color("border"),
      edge: color("graph-edge"), selected: color("graph-selected"), connection: color("connection"),
      light: color("graph-light"), labelBackground: color("graph-label-background"),
      nodes: { resource: color("blue"), note: color("purple"), dictionary_entry: color("teal"), project: color("green") } as Record<string, string>,
    }
  }, [theme])
}
