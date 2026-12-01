import { useEffect, useState } from "react"

export type ReadingSettings = {
  size: number
  leading: number
  measure: number
}

export const readingDefaults: ReadingSettings = {
  size: 17,
  leading: 1.7,
  measure: 800,
}

const storageKey = "folio.reading"

export function useReadingSettings() {
  const [settings, setSettings] = useState<ReadingSettings>(() => {
    try {
      const stored = window.localStorage.getItem(storageKey)
      if (!stored) return readingDefaults
      const parsed = JSON.parse(stored) as Partial<ReadingSettings>
      return {
        size: clamp(parsed.size, 15, 22, readingDefaults.size),
        leading: clamp(parsed.leading, 1.45, 2, readingDefaults.leading),
        measure: clamp(parsed.measure, 640, 960, readingDefaults.measure),
      }
    } catch {
      return readingDefaults
    }
  })

  useEffect(() => {
    window.localStorage.setItem(storageKey, JSON.stringify(settings))
  }, [settings])

  return [settings, setSettings] as const
}

function clamp(value: number | undefined, min: number, max: number, fallback: number) {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback
  return Math.min(max, Math.max(min, value))
}
