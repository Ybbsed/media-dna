import { useEffect, useState } from 'react'
import { getHealth } from '../lib/api'
import type { HealthResponse } from '../types/api'

/** Pollt /api/health. `health === null` nach `checked` bedeutet: Backend offline. */
export function useHealth(intervalMs = 15_000): { health: HealthResponse | null; checked: boolean } {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [checked, setChecked] = useState(false)

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const h = await getHealth()
        if (!cancelled) setHealth(h)
      } catch {
        if (!cancelled) setHealth(null)
      } finally {
        if (!cancelled) setChecked(true)
      }
    }
    void check()
    const id = setInterval(() => void check(), intervalMs)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [intervalMs])

  return { health, checked }
}
