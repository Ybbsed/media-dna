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
  'youtube',
  'youtube_short',
  'twitch',
  'music',
  'movie',
  'series',
  'live_tv',
  'audiobook',
  'ebook',
  'manga',
]

export const MEDIA_META: Record<MediaType, { label: string; color: string }> = {
  game: { label: 'Games', color: '#1A9FFF' },
  movie: { label: 'Film', color: '#F59E0B' },
  series: { label: 'Serie', color: '#F97316' },
  music: { label: 'Musik', color: '#1DB954' },
  youtube: { label: 'YouTube', color: '#FF0033' },
  youtube_short: { label: 'YT Shorts', color: '#FF5E7E' },
  twitch: { label: 'Twitch', color: '#9146FF' },
  live_tv: { label: 'Live-TV', color: '#14B8A6' },
  audiobook: { label: 'Hörbuch', color: '#FACC15' },
  ebook: { label: 'E-Book', color: '#818CF8' },
  manga: { label: 'Manga', color: '#EC4899' },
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
  regal: { label: 'Regal', media: 'audiobook' },
  stremio: { label: 'Stremio', media: 'movie' },
  spotify: { label: 'Spotify', media: 'music' },
  listenbrainz: { label: 'ListenBrainz', media: 'music' },
  youtube: { label: 'YouTube', media: 'youtube' },
  youtube_extension: { label: 'YouTube (Live)', media: 'youtube' },
  youtube_takeout: { label: 'YouTube (Takeout)', media: 'youtube' },
  twitch: { label: 'Twitch', media: 'twitch' },
  twitch_extension: { label: 'Twitch (Live)', media: 'twitch' },
}

export function sourceMeta(name: string): { label: string; color: string } {
  const entry = SOURCE_META[name.toLowerCase()]
  return entry
    ? { label: entry.label, color: MEDIA_META[entry.media].color }
    : { label: name, color: COLORS.ink3 }
}