import { useCallback, useState } from 'react'
import type { SettingField, SettingsSavePayload } from '../types/api'

/** Lokale, noch nicht gespeicherte Änderungen an den Einstellungen. */
export function useSettingsDraft() {
  const [values, setValues] = useState<Record<string, string>>({})
  const [cleared, setCleared] = useState<ReadonlySet<string>>(new Set())

  const setValue = useCallback((field: SettingField, value: string) => {
    const original = field.kind === 'secret' ? '' : (field.value ?? '')
    setValues((prev) => {
      const next = { ...prev }
      if (value === original) delete next[field.key]
      else next[field.key] = value
      return next
    })
    if (field.kind === 'secret' && value) {
      setCleared((prev) => {
        if (!prev.has(field.key)) return prev
        const next = new Set(prev)
        next.delete(field.key)
        return next
      })
    }
  }, [])

  const toggleClear = useCallback((field: SettingField) => {
    setCleared((prev) => {
      const next = new Set(prev)
      if (next.has(field.key)) next.delete(field.key)
      else next.add(field.key)
      return next
    })
    setValues((prev) => {
      if (!(field.key in prev)) return prev
      const next = { ...prev }
      delete next[field.key]
      return next
    })
  }, [])

  const discard = useCallback((keys: readonly string[]) => {
    setValues((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))))
    setCleared((prev) => new Set([...prev].filter((k) => !keys.includes(k))))
  }, [])

  const payloadFor = useCallback(
    (keys: readonly string[] | null, markComplete = false): SettingsSavePayload => ({
      values: Object.fromEntries(Object.entries(values).filter(([k]) => !keys || keys.includes(k))),
      clear_keys: [...cleared].filter((k) => !keys || keys.includes(k)),
      mark_setup_complete: markComplete,
    }),
    [values, cleared],
  )

  const dirtyKeys = [...Object.keys(values), ...cleared]

  return { values, cleared, setValue, toggleClear, discard, payloadFor, dirty: dirtyKeys.length > 0, dirtyKeys }
}
