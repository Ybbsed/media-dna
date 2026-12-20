import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type SkinId =
  | 'obsidian'
  | 'aurora'
  | 'telemetry'
  | 'velvet'
  | 'slate'
  | 'paper'
  | 'eink'
  | 'tokyo'
  | 'moss'
  | 'amber'
  | 'stargazer'
  | 'sakura'

export type Density = 'comfortable' | 'compact'
export type AmbientMode = 'dynamic' | 'calm'

export interface SkinTokens {
  canvas: string
  surface: string
  raised: string
  hairline: string
  ink: string
  ink2: string
  ink3: string
  accent: string
  accentSoft: string
  emptyCell: string
  chartGrid: string
  pointerFill: string
}

export interface SkinDefinition {
  id: SkinId
  name: string
  mode: 'dark' | 'light'
  badge?: 'light' | 'whimsy' | 'retro'
  tagline: { de: string; en: string }
  swatches: readonly [string, string, string, string]
  tokens: SkinTokens
}

export const SKINS: readonly SkinDefinition[] = [
  {
    id: 'obsidian',
    name: 'Obsidian Studio',
    mode: 'dark',
    tagline: {
      de: 'Architektonisch dunkel · Karmesin',
      en: 'Architectural dark · Crimson',
    },
    swatches: ['#090A0D', '#12141A', '#252936', '#D91A47'],
    tokens: {
      canvas: '#090A0D',
      surface: '#111318',
      raised: '#191C24',
      hairline: '#232733',
      ink: '#F5F6FA',
      ink2: '#A5ADBE',
      ink3: '#6B7285',
      accent: '#D91A47',
      accentSoft: 'rgba(217, 26, 71, 0.16)',
      emptyCell: '#161922',
      chartGrid: 'rgba(148, 163, 184, 0.10)',
      pointerFill: 'rgba(255, 255, 255, 0.04)',
    },
  },
  {
    id: 'aurora',
    name: 'Midnight Glass',
    mode: 'dark',
    tagline: {
      de: 'Frosted Glass & Live-Glow',
      en: 'Frosted glass & live glow',
    },
    swatches: ['#060A14', '#0F172A', '#263554', '#7C5CFF'],
    tokens: {
      canvas: '#060A14',
      surface: '#0E1526',
      raised: '#162038',
      hairline: '#243252',
      ink: '#F1F5FF',
      ink2: '#9EB0D1',
      ink3: '#64779B',
      accent: '#7C5CFF',
      accentSoft: 'rgba(124, 92, 255, 0.18)',
      emptyCell: '#111A2E',
      chartGrid: 'rgba(148, 180, 255, 0.11)',
      pointerFill: 'rgba(148, 180, 255, 0.06)',
    },
  },
  {
    id: 'telemetry',
    name: 'Telemetry Grid',
    mode: 'dark',
    tagline: {
      de: 'Dot-Grid, scharf & Ice-Cyan',
      en: 'Dot-grid, sharp & Ice Cyan',
    },
    swatches: ['#0A0C0F', '#11151B', '#222A35', '#0EA5E9'],
    tokens: {
      canvas: '#0A0C0F',
      surface: '#10141A',
      raised: '#171D26',
      hairline: '#232C38',
      ink: '#EEF2F7',
      ink2: '#94A3B8',
      ink3: '#64748B',
      accent: '#0284C7',
      accentSoft: 'rgba(14, 165, 233, 0.16)',
      emptyCell: '#141921',
      chartGrid: 'rgba(148, 163, 184, 0.12)',
      pointerFill: 'rgba(56, 189, 248, 0.06)',
    },
  },
  {
    id: 'velvet',
    name: 'Velvet Archive',
    mode: 'dark',
    tagline: {
      de: 'Espresso, Pergament & Messing',
      en: 'Espresso, parchment & brass',
    },
    swatches: ['#110E0C', '#1A1613', '#312924', '#C4832D'],
    tokens: {
      canvas: '#110E0C',
      surface: '#1A1512',
      raised: '#241E1A',
      hairline: '#332B25',
      ink: '#F5EFE6',
      ink2: '#B8ACA0',
      ink3: '#84786D',
      accent: '#B97824',
      accentSoft: 'rgba(217, 155, 67, 0.16)',
      emptyCell: '#211B17',
      chartGrid: 'rgba(245, 239, 230, 0.09)',
      pointerFill: 'rgba(245, 239, 230, 0.05)',
    },
  },
  {
    id: 'slate',
    name: 'Nordic Slate',
    mode: 'dark',
    tagline: {
      de: 'Ruhiges Schieferblau & Indigo',
      en: 'Calm slate blue & indigo',
    },
    swatches: ['#0D131C', '#141D2A', '#263447', '#6366F1'],
    tokens: {
      canvas: '#0D131C',
      surface: '#141C28',
      raised: '#1C2738',
      hairline: '#28364A',
      ink: '#EDF2F9',
      ink2: '#9BAAC0',
      ink3: '#687991',
      accent: '#6366F1',
      accentSoft: 'rgba(99, 102, 241, 0.18)',
      emptyCell: '#182231',
      chartGrid: 'rgba(155, 170, 192, 0.11)',
      pointerFill: 'rgba(255, 255, 255, 0.04)',
    },
  },
  {
    id: 'paper',
    name: 'Studio Paper',
    mode: 'light',
    badge: 'light',
    tagline: {
      de: 'Warmes Magazin-Papier & Tinte',
      en: 'Warm editorial paper & ink',
    },
    swatches: ['#F3EFE6', '#FFFDF9', '#DDD6C7', '#B91C3C'],
    tokens: {
      canvas: '#F3EFE6',
      surface: '#FFFDF9',
      raised: '#ECE7DC',
      hairline: '#DCD5C7',
      ink: '#181715',
      ink2: '#57534C',
      ink3: '#7A756B',
      accent: '#B91C3C',
      accentSoft: 'rgba(185, 28, 60, 0.11)',
      emptyCell: '#E7E1D4',
      chartGrid: 'rgba(24, 23, 21, 0.09)',
      pointerFill: 'rgba(24, 23, 21, 0.04)',
    },
  },
  {
    id: 'eink',
    name: 'E-Ink Paper',
    mode: 'light',
    badge: 'light',
    tagline: {
      de: 'KOReader-Vibe · Matt & monochrom',
      en: 'KOReader vibe · Matte & crisp',
    },
    swatches: ['#F0EDE6', '#FAF8F3', '#C9C4B8', '#181816'],
    tokens: {
      canvas: '#F0EDE6',
      surface: '#FAF8F3',
      raised: '#E6E2D8',
      hairline: '#C5C0B4',
      ink: '#141413',
      ink2: '#464540',
      ink3: '#6E6C64',
      accent: '#181816',
      accentSoft: 'rgba(24, 24, 22, 0.09)',
      emptyCell: '#E3DFD5',
      chartGrid: 'rgba(20, 20, 19, 0.10)',
      pointerFill: 'rgba(20, 20, 19, 0.05)',
    },
  },
  {
    id: 'tokyo',
    name: 'Tokyo Neon',
    mode: 'dark',
    tagline: {
      de: 'Nachtviolett, Magenta & Cyan',
      en: 'Night violet, magenta & cyan',
    },
    swatches: ['#0D0B16', '#161228', '#2F2952', '#E11D74'],
    tokens: {
      canvas: '#0D0B16',
      surface: '#151226',
      raised: '#1F1B38',
      hairline: '#302A54',
      ink: '#F6F2FF',
      ink2: '#B5ACDA',
      ink3: '#766DA1',
      accent: '#E11D74',
      accentSoft: 'rgba(225, 29, 116, 0.18)',
      emptyCell: '#1B1730',
      chartGrid: 'rgba(181, 172, 218, 0.12)',
      pointerFill: 'rgba(34, 211, 238, 0.07)',
    },
  },
  {
    id: 'moss',
    name: 'Forest Terrarium',
    mode: 'dark',
    tagline: {
      de: 'Tiefes Waldmoos & ruhiges Grün',
      en: 'Deep woodland moss & calm green',
    },
    swatches: ['#0A100D', '#111A15', '#24382D', '#16A34A'],
    tokens: {
      canvas: '#0A100D',
      surface: '#111A15',
      raised: '#18251E',
      hairline: '#24382D',
      ink: '#EDF5EF',
      ink2: '#9CB8A6',
      ink3: '#668371',
      accent: '#16A34A',
      accentSoft: 'rgba(22, 163, 74, 0.18)',
      emptyCell: '#15201A',
      chartGrid: 'rgba(156, 184, 166, 0.11)',
      pointerFill: 'rgba(74, 222, 128, 0.05)',
    },
  },
  {
    id: 'amber',
    name: 'Amber CRT',
    mode: 'dark',
    badge: 'retro',
    tagline: {
      de: 'Phosphor-Bernstein & Scanlines',
      en: 'Phosphor amber & scanlines',
    },
    swatches: ['#090704', '#130F08', '#332613', '#D97706'],
    tokens: {
      canvas: '#090704',
      surface: '#130F08',
      raised: '#1D160C',
      hairline: '#362814',
      ink: '#FDE8BE',
      ink2: '#D4A558',
      ink3: '#8F6C33',
      accent: '#C9750A',
      accentSoft: 'rgba(245, 158, 11, 0.18)',
      emptyCell: '#1A130A',
      chartGrid: 'rgba(245, 158, 11, 0.13)',
      pointerFill: 'rgba(245, 158, 11, 0.08)',
    },
  },
  {
    id: 'stargazer',
    name: 'Starlight',
    mode: 'dark',
    badge: 'whimsy',
    tagline: {
      de: 'Funkelnder Nachthimmel & Mondgold',
      en: 'Twinkling night sky & moonbeam',
    },
    swatches: ['#0B0E1D', '#13172E', '#2B335E', '#6D5DF6'],
    tokens: {
      canvas: '#0B0E1D',
      surface: '#13172E',
      raised: '#1B2140',
      hairline: '#2B335E',
      ink: '#F4F5FF',
      ink2: '#AAB2DC',
      ink3: '#6E78A8',
      accent: '#6D5DF6',
      accentSoft: 'rgba(109, 93, 246, 0.20)',
      emptyCell: '#171C36',
      chartGrid: 'rgba(170, 178, 220, 0.12)',
      pointerFill: 'rgba(251, 191, 36, 0.06)',
    },
  },
  {
    id: 'sakura',
    name: 'Matcha & Sakura',
    mode: 'light',
    badge: 'whimsy',
    tagline: {
      de: 'Kirschblüte, Creme & weiche Formen',
      en: 'Sakura blush, cream & soft pills',
    },
    swatches: ['#FAF4F2', '#FFFDFC', '#E6D2CE', '#D63D6C'],
    tokens: {
      canvas: '#FAF4F2',
      surface: '#FFFDFC',
      raised: '#F3E7E4',
      hairline: '#E5D0CC',
      ink: '#241A1F',
      ink2: '#66525C',
      ink3: '#947B87',
      accent: '#D63D6C',
      accentSoft: 'rgba(214, 61, 108, 0.12)',
      emptyCell: '#EFE2DF',
      chartGrid: 'rgba(36, 26, 31, 0.08)',
      pointerFill: 'rgba(214, 61, 108, 0.05)',
    },
  },
]

const SKIN_STORAGE_KEY = 'media_dna_skin'
const DENSITY_STORAGE_KEY = 'media_dna_density'
const AMBIENT_STORAGE_KEY = 'media_dna_ambient'

const SKIN_MAP: Record<SkinId, SkinDefinition> = Object.fromEntries(
  SKINS.map((s) => [s.id, s]),
) as Record<SkinId, SkinDefinition>

function readStoredSkin(): SkinId {
  try {
    const saved = window.localStorage.getItem(SKIN_STORAGE_KEY) as SkinId | null
    if (saved && saved in SKIN_MAP) return saved
  } catch {
    // ignore storage errors
  }
  return 'obsidian'
}

function readStoredDensity(): Density {
  try {
    const saved = window.localStorage.getItem(DENSITY_STORAGE_KEY)
    if (saved === 'compact' || saved === 'comfortable') return saved
  } catch {
    // ignore
  }
  return 'comfortable'
}

function readStoredAmbient(): AmbientMode {
  try {
    const saved = window.localStorage.getItem(AMBIENT_STORAGE_KEY)
    if (saved === 'calm' || saved === 'dynamic') return saved
  } catch {
    // ignore
  }
  return 'dynamic'
}

function applySkinToDom(skin: SkinDefinition, density: Density, ambient: AmbientMode) {
  const root = document.documentElement
  root.dataset.skin = skin.id
  root.dataset.mode = skin.mode
  root.dataset.density = density
  root.dataset.ambient = ambient
  root.style.colorScheme = skin.mode

  const t = skin.tokens
  root.style.setProperty('--color-canvas', t.canvas)
  root.style.setProperty('--color-surface', t.surface)
  root.style.setProperty('--color-raised', t.raised)
  root.style.setProperty('--color-hairline', t.hairline)
  root.style.setProperty('--color-ink', t.ink)
  root.style.setProperty('--color-ink-2', t.ink2)
  root.style.setProperty('--color-ink-3', t.ink3)
  root.style.setProperty('--color-accent', t.accent)
  root.style.setProperty('--accent-soft', t.accentSoft)
}

interface SkinContextValue {
  skin: SkinDefinition
  skinId: SkinId
  setSkin: (id: SkinId) => void
  density: Density
  setDensity: (d: Density) => void
  ambient: AmbientMode
  setAmbient: (a: AmbientMode) => void
}

const SkinContext = createContext<SkinContextValue>({
  skin: SKIN_MAP.obsidian,
  skinId: 'obsidian',
  setSkin: () => {},
  density: 'comfortable',
  setDensity: () => {},
  ambient: 'dynamic',
  setAmbient: () => {},
})

export function SkinProvider({ children }: { children: ReactNode }) {
  const [skinId, setSkinId] = useState<SkinId>(readStoredSkin)
  const [density, setDensityState] = useState<Density>(readStoredDensity)
  const [ambient, setAmbientState] = useState<AmbientMode>(readStoredAmbient)

  const skin = SKIN_MAP[skinId] ?? SKIN_MAP.obsidian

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

export function useSkin() {
  return useContext(SkinContext)
}