import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { errorMessage, type ApiResult } from '../lib/api'

export interface ResourceState<T> {
  data: T | null
  demo: boolean
  loading: boolean
  error: string | null
  reload: () => void
}

interface Settled<T> {
  key: string
  data: T | null
  demo: boolean
  error: string | null
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Strukturelles Teilen: unveränderte Teilbäume behalten ihre Objekt-Identität.
 * So rendern Charts beim Polling nicht neu, wenn sich nur z. B. `live_now` ändert.
 */
function stabilize<T>(prev: T, next: T): T {
  if (prev === next) return prev
  if (JSON.stringify(prev) === JSON.stringify(next)) return prev
  if (isRecord(prev) && isRecord(next)) {
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(next)) out[k] = k in prev ? stabilize(prev[k], next[k]) : next[k]
    return out as T
  }
  return next
}

interface Options {
  /** Stilles Nachladen im Intervall (pausiert bei verstecktem Tab). */
  pollMs?: number
}

/**
 * Lädt eine Ressource neu, sobald sich `deps` (primitive Werte) ändern oder `reload()` aufgerufen wird.
 * Vorherige Daten bleiben während des Nachladens sichtbar (kein Flackern beim Zeitraumwechsel).
 */
export function useResource<T>(
  loader: () => Promise<ApiResult<T>>,
  deps: ReadonlyArray<string | number | boolean>,
  { pollMs }: Options = {},
): ResourceState<T> {
  const [tick, setTick] = useState(0)
  const [settled, setSettled] = useState<Settled<T>>({ key: '', data: null, demo: false, error: null })
  const loaderRef = useRef(loader)
  useEffect(() => {
    loaderRef.current = loader
  })

  const key = useMemo(() => JSON.stringify([...deps, tick]), [deps, tick])

  useEffect(() => {
    let cancelled = false
    loaderRef.current()
      .then((res) => {
        if (cancelled) return
        setSettled((prev) => ({
          key,
          data: prev.data ? stabilize(prev.data, res.data) : res.data,
          demo: res.demo,
          error: null,
        }))
      })
      .catch((err: unknown) => {
        if (!cancelled) setSettled((s) => ({ ...s, key, error: errorMessage(err) }))
      })
    return () => {
      cancelled = true
    }
  }, [key])

  useEffect(() => {
    if (!pollMs) return
    let cancelled = false
    const id = setInterval(() => {
      if (document.hidden) return
      loaderRef.current()
        .then((res) => {
          if (cancelled) return
          setSettled((prev) => ({
            key: prev.key,
            data: prev.data ? stabilize(prev.data, res.data) : res.data,
            demo: res.demo,
            error: null,
          }))
        })
        .catch(() => {
          /* stilles Polling: Fehler nicht anzeigen, vorhandene Daten behalten */
        })
    }, pollMs)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [pollMs, key])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const loading = settled.key !== key

  return { data: settled.data, demo: settled.demo, loading, error: loading ? null : settled.error, reload }
}
