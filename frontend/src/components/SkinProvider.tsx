import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  AMBIENT_STORAGE_KEY,
  DENSITY_STORAGE_KEY,
  SKIN_MAP,
  SKIN_STORAGE_KEY,
  SkinContext,
  applySkinToDom,
  readStoredAmbient,
  readStoredDensity,
  readStoredSkin,
  type AmbientMode,
  type Density,
  type SkinId,
} from '../lib/skins'

export function SkinProvider({ children }: { children: ReactNode }) {
  const [skinId, setSkinId] = useState<SkinId>(readStoredSkin)
  const [density, setDensityState] = useState<Density>(readStoredDensity)
  const [ambient, setAmbientState] = useState<AmbientMode>(readStoredAmbient)

  const skin = SKIN_MAP[skinId] ?? SKIN_MAP.stargazer

  useEffect(() => {
    applySkinToDom(skin, density, ambient)
  }, [skin, density, ambient])

  const setSkin = useCallback((id: SkinId) => {
    if (!(id in SKIN_MAP)) return
    setSkinId(id)
    try {
      window.localStorage.setItem(SKIN_STORAGE_KEY, id)
    } catch {
      // ignore
    }
  }, [])

  const setDensity = useCallback((d: Density) => {
    setDensityState(d)
    try {
      window.localStorage.setItem(DENSITY_STORAGE_KEY, d)
    } catch {
      // ignore
    }
  }, [])

  const setAmbient = useCallback((a: AmbientMode) => {
    setAmbientState(a)
    try {
      window.localStorage.setItem(AMBIENT_STORAGE_KEY, a)
    } catch {
      // ignore
    }
  }, [])

  return (
    <SkinContext.Provider value={{ skin, skinId, setSkin, density, setDensity, ambient, setAmbient }}>
      {children}
    </SkinContext.Provider>
  )
}