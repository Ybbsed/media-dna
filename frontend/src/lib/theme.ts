import type { MediaType } from '../types/api'

/** Spiegel der Tokens aus index.css – ECharts braucht echte Hex-Werte. */
export const COLORS = {
  canvas: '#111113',
  surface: '#1A1A1D',
  raised: '#232328',
  hairline: '#2C2C33',
  ink: '#F3F3F5',
  ink2: '#A1A1AA',
  ink3: '#71717A',
  accent: '#A4133C',
} as const

export const FONT_MONO = '"JetBrains Mono Variable", ui-monospace, "Cascadia Mono", Consolas, monospace'
export const FONT_SANS = '"Inter Variable", ui-sans-serif, system-ui, "Segoe UI", sans-serif'

export const MEDIA_ORDER: readonly MediaType[] = [
  'game',
  'movie',
  'series',
  'music',
  'youtube',
  'youtube_short',
  'live_tv',
]

/**
 * Film/Serie sowie YouTube/YT Shorts teilen sich jeweils eine Farbfamilie
 * mit klar unterscheidbaren Helligkeitsstufen für gestapelte Balken.
 */
export const MEDIA_META: Record<MediaType, { label: string; color: string }> = {
  game: { label: 'Games', color: '#A4133C' },
  movie: { label: 'Film', color: '#3B82F6' },
  series: { label: 'Serie', color: '#8DB4F8' },
  music: { label: 'Musik', color: '#10B981' },
  youtube: { label: 'YouTube', color: '#F59E0B' },
  youtube_short: { label: 'YT Shorts', color: '#FDBA74' },
  live_tv: { label: 'Live-TV', color: '#8B5CF6' },
}

/** Tolerant gegenüber unbekannten Medienarten aus dem Backend. */
export function mediaMeta(type: string): { label: string; color: string } {
  return (MEDIA_META as Record<string, { label: string; color: string }>)[type] ?? {
    label: type,
    color: COLORS.ink3,
  }
}

/** `source` ist im Backend ein freier String; bekannte Quellen bekommen Label + Farbe. */
const SOURCE_META: Record<string, { label: string; media: MediaType }> = {
  steam: { label: 'Steam', media: 'game' },
  ynotv: { label: 'ynoTV', media: 'live_tv' },
  stremio: { label: 'Stremio', media: 'movie' },
  spotify: { label: 'Spotify', media: 'music' },
  listenbrainz: { label: 'ListenBrainz', media: 'music' },
  youtube: { label: 'YouTube', media: 'youtube' },
  youtube_extension: { label: 'YouTube (Live)', media: 'youtube' },
  youtube_takeout: { label: 'YouTube (Takeout)', media: 'youtube' },
}

export function sourceMeta(name: string): { label: string; color: string } {
  const entry = SOURCE_META[name.toLowerCase()]
  return entry
    ? { label: entry.label, color: MEDIA_META[entry.media].color }
    : { label: name, color: COLORS.ink3 }
}