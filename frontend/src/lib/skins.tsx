import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type SkinId =
  | 'stargazer'
  | 'terrarium'
  | 'sakura'
  | 'aquarium'
  | 'cozy_cafe'
  | 'arcade'
  | 'notebook'
  | 'amber'
  | 'obsidian'
  | 'eink'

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
  icon: string
  ornament?: string
  mode: 'dark' | 'light'
  sharp?: boolean
  badge?: 'whimsy' | 'cozy' | 'retro' | 'light' | 'clean'
  tagline: { de: string; en: string }
  swatches: readonly [string, string, string, string]
  tokens: SkinTokens
}

export const SKINS: readonly SkinDefinition[] = [
  {
    id: 'stargazer',
    name: 'Starlight Observatory',
    icon: '🌙',
    ornament: '✦',
    mode: 'dark',
    badge: 'whimsy',
    tagline: {
      de: 'Sternbilder, Halbmond & Sternschnuppen',
      en: 'Constellations, crescent moon & shooting stars',
    },
    swatches: ['#070A18', '#111633', '#2B3569', '#8B7BFF'],
    tokens: {
      canvas: '#070A18',
      surface: '#10152E',
      raised: '#192045',
      hairline: '#2B3569',
      ink: '#F5F6FF',
      ink2: '#B4BBE3',
      ink3: '#737DB2',
      accent: '#7C6CF6',
      accentSoft: 'rgba(124, 108, 246, 0.22)',
      emptyCell: '#151B3B',
      chartGrid: 'rgba(180, 187, 227, 0.13)',
      pointerFill: 'rgba(251, 191, 36, 0.08)',
    },
  },
  {
    id: 'terrarium',
    name: 'Forest Terrarium',
    icon: '🌿',
    ornament: '✿',
    mode: 'dark',
    badge: 'cozy',
    tagline: {
      de: 'Waldmoos, Farn & goldene Glühwürmchen',
      en: 'Woodland moss, ferns & golden fireflies',
    },
    swatches: ['#070E0A', '#101B14', '#263F2F', '#22B567'],
    tokens: {
      canvas: '#070E0A',
      surface: '#0F1A14',
      raised: '#17281E',
      hairline: '#263F2F',
      ink: '#EFF7F1',
      ink2: '#A3C2AE',
      ink3: '#688B75',
      accent: '#1FA961',
      accentSoft: 'rgba(31, 169, 97, 0.20)',
      emptyCell: '#132219',
      chartGrid: 'rgba(163, 194, 174, 0.12)',
      pointerFill: 'rgba(250, 204, 21, 0.07)',
    },
  },
  {
    id: 'sakura',
    name: 'Matcha & Sakura',
    icon: '🌸',
    ornament: '❀',
    mode: 'light',
    badge: 'whimsy',
    tagline: {
      de: 'Schwebende Kirschblüten & warmes Creme',
      en: 'Drifting sakura petals & soft blush cream',
    },
    swatches: ['#FBF3F1', '#FFFDFC', '#E8CFCA', '#D94673'],
    tokens: {
      canvas: '#FBF3F1',
      surface: '#FFFDFC',
      raised: '#F5E7E4',
      hairline: '#E6CECA',
      ink: '#281A21',
      ink2: '#6B525E',
      ink3: '#977A88',
      accent: '#D94673',
      accentSoft: 'rgba(217, 70, 115, 0.14)',
      emptyCell: '#F0E1DD',
      chartGrid: 'rgba(40, 26, 33, 0.08)',
      pointerFill: 'rgba(217, 70, 115, 0.06)',
    },
  },
  {
    id: 'aquarium',
    name: 'Abyssal Aquarium',
    icon: '🪼',
    ornament: '◌',
    mode: 'dark',
    badge: 'whimsy',
    tagline: {
      de: 'Tiefsee-Lichtstrahlen, Bläschen & Quallen',
      en: 'Ocean sunbeams, bubbles & glowing jellyfish',
    },
    swatches: ['#041019', '#091E2D', '#184059', '#14B8C4'],
    tokens: {
      canvas: '#041019',
      surface: '#081D2B',
      raised: '#0F2B3E',
      hairline: '#1B445E',
      ink: '#EAF9FF',
      ink2: '#92C2D8',
      ink3: '#5587A1',
      accent: '#0FA8B8',
      accentSoft: 'rgba(20, 184, 196, 0.20)',
      emptyCell: '#0C2536',
      chartGrid: 'rgba(146, 194, 216, 0.13)',
      pointerFill: 'rgba(56, 224, 238, 0.08)',
    },
  },
  {
    id: 'cozy_cafe',
    name: 'Rainy Lo-Fi Café',
    icon: '☕',
    ornament: '◈',
    mode: 'dark',
    badge: 'cozy',
    tagline: {
      de: 'Regentropfen, Lichterketten & Espresso',
      en: 'Window rain, fairy lights & warm espresso',
    },
    swatches: ['#140F0C', '#201813', '#3D2E25', '#D9822B'],
    tokens: {
      canvas: '#140F0C',
      surface: '#1F1713',
      raised: '#2B201A',
      hairline: '#403027',
      ink: '#FAF2E8',
      ink2: '#C7B5A5',
      ink3: '#8F7B6B',
      accent: '#CF7A27',
      accentSoft: 'rgba(217, 130, 43, 0.20)',
      emptyCell: '#271D17',
      chartGrid: 'rgba(250, 242, 232, 0.10)',
      pointerFill: 'rgba(251, 191, 36, 0.08)',
    },
  },
  {
    id: 'arcade',
    name: 'Pixel Arcade',
    icon: '👾',
    ornament: '★',
    mode: 'dark',
    sharp: true,
    badge: 'retro',
    tagline: {
      de: 'Synthwave-Horizont, Neon-Grid & Sterne',
      en: 'Synthwave horizon, neon grid & pixel stars',
    },
    swatches: ['#120820', '#1B0E30', '#3F1F6B', '#F02287'],
    tokens: {
      canvas: '#120820',
      surface: '#1A0E2E',
      raised: '#261542',
      hairline: '#42246E',
      ink: '#FDF4FF',
      ink2: '#C8B4EB',
      ink3: '#8870B5',
      accent: '#E81F82',
      accentSoft: 'rgba(240, 34, 135, 0.22)',
      emptyCell: '#22123A',
      chartGrid: 'rgba(34, 211, 238, 0.15)',
      pointerFill: 'rgba(34, 211, 238, 0.09)',
    },
  },
  {
    id: 'notebook',
    name: 'Sketchbook Paper',
    icon: '📓',
    ornament: '✎',
    mode: 'light',
    badge: 'cozy',
    tagline: {
      de: 'Notizbuch-Raster, Randlinie & Papier-Karten',
      en: 'Dot-grid paper, margin line & tactile cards',
    },
    swatches: ['#F6F1E4', '#FFFDF7', '#D9CEB8', '#C83A3A'],
    tokens: {
      canvas: '#F6F1E4',
      surface: '#FFFDF7',
      raised: '#EFE8D8',
      hairline: '#D4C9B2',
      ink: '#1E1B18',
      ink2: '#5B5349',
      ink3: '#857B6E',
      accent: '#C83A3A',
      accentSoft: 'rgba(200, 58, 58, 0.12)',
      emptyCell: '#EAE2D0',
      chartGrid: 'rgba(30, 27, 24, 0.10)',
      pointerFill: 'rgba(200, 58, 58, 0.05)',
    },
  },
  {
    id: 'amber',
    name: 'Amber CRT',
    icon: '📟',
    ornament: '▸',
    mode: 'dark',
    sharp: true,
    badge: 'retro',
    tagline: {
      de: 'Phosphor-Bernstein, Scanlines & Mono-Look',
      en: 'Phosphor amber, scanlines & mono terminal',
    },
    swatches: ['#090704', '#130F08', '#382914', '#D97706'],
    tokens: {
      canvas: '#090704',
      surface: '#130F08',
      raised: '#1D160C',
      hairline: '#382914',
      ink: '#FDE8BE',
      ink2: '#D4A558',
      ink3: '#8F6C33',
      accent: '#C9750A',
      accentSoft: 'rgba(245, 158, 11, 0.18)',
      emptyCell: '#1A130A',
      chartGrid: 'rgba(245, 158, 11, 0.14)',
      pointerFill: 'rgba(245, 158, 11, 0.09)',
    },
  },
  {
    id: 'obsidian',
    name: 'Obsidian Studio',
    icon: '◆',
    mode: 'dark',
    badge: 'clean',
    tagline: {
      de: 'Clean Dark · Ruhig & ohne Ablenkung',
      en: 'Clean dark · Focused & distraction-free',
    },
    swatches: ['#090A0D', '#111318', '#232733', '#D91A47'],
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
    id: 'eink',
    name: 'E-Ink Paper',
    icon: '◻',
    mode: 'light',
    sharp: true,
    badge: 'light',
    tagline: {
      de: 'KOReader-Vibe · Matt, scharf & puristisch',
      en: 'KOReader vibe · Matte, crisp & pure',
    },
    swatches: ['#F0EDE6', '#FAF8F3', '#C5C0B4', '#181816'],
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
]

const SKIN_STORAGE_KEY = 'media_dna_skin'
const DENSITY_STORAGE_KEY = 'media_dna_density'
const AMBIENT_STORAGE_KEY = 'media_dna_ambient'

const LEGACY_SKIN_MAP: Record<string, SkinId> = {
  aurora: 'stargazer',
  moss: 'terrarium',
  velvet: 'cozy_cafe',
  tokyo: 'arcade',
  paper: 'notebook',
  slate: 'obsidian',
  telemetry: 'obsidian',
}

const SKIN_MAP: Record<SkinId, SkinDefinition> = Object.fromEntries(
  SKINS.map((s) => [s.id, s]),
) as Record<SkinId, SkinDefinition>

function readStoredSkin(): SkinId {
  try {
    const saved = window.localStorage.getItem(SKIN_STORAGE_KEY)
    if (saved) {
      if (saved in SKIN_MAP) return saved as SkinId
      const legacy = LEGACY_SKIN_MAP[saved]
      if (legacy) return legacy
    }
  } catch {
    // ignore storage errors
  }
  return 'stargazer'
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
  skin: SKIN_MAP.stargazer,
  skinId: 'stargazer',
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

export function useSkin() {
  return useContext(SkinContext)
}