import type {
  CollectorStatus,
  DailyActivityPoint,
  MediaType,
  MediaTypeBreakdown,
  OverviewResponse,
  RangeDays,
  RecentItemStat,
  SyncResponse,
  TagStat,
} from '../types/api'
import { MEDIA_ORDER } from './theme'

/**
 * Deterministische Demo-Daten (nur genutzt, wenn das Backend nicht erreichbar ist).
 * Gleicher Kalendertag => gleiche Werte, egal welcher Zeitraum gewählt ist.
 */

const ALL_TIME_DEMO_DAYS = 180
const MOCK_EPOCH = Date.now() // stabile Zeitstempel zwischen Polls

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const isoDay = (d: Date): string => d.toISOString().slice(0, 10)
const round2 = (n: number): number => Math.round(n * 100) / 100

function buildDay(date: string): DailyActivityPoint {
  const rand = mulberry32(hashString(date))
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay()
  const weekend = weekday === 0 || weekday === 6
  const breakdown: Record<string, number> = {}

  if (rand() >= 0.12) {
    const h = (min: number, max: number) => round2(min + rand() * (max - min))
    if (rand() < (weekend ? 0.8 : 0.45)) breakdown.game = h(0.8, weekend ? 5 : 2.5)
    if (rand() < 0.22) breakdown.movie = h(1.2, 2.8)
    if (rand() < 0.42) breakdown.series = h(0.5, weekend ? 3.2 : 2)
    if (rand() < 0.9) breakdown.music = h(0.7, 3.5)
    if (rand() < 0.55) breakdown.youtube = h(0.2, 1.8)
    if (rand() < 0.25) breakdown.live_tv = h(0.3, 2)
  }
  const total_hours = round2(Object.values(breakdown).reduce((a, b) => a + b, 0))
  return { date, total_hours, breakdown }
}

const TAG_SEED: Array<Pick<TagStat, 'tag' | 'sources'> & { w: number }> = [
  { tag: 'Roguelike', sources: ['steam'], w: 1.0 },
  { tag: 'Science-Fiction', sources: ['stremio', 'steam', 'youtube'], w: 0.92 },
  { tag: 'Ambient', sources: ['spotify'], w: 0.84 },
  { tag: 'Dokumentation', sources: ['stremio', 'youtube', 'ynotv'], w: 0.7 },
  { tag: 'Elektronik', sources: ['spotify', 'youtube'], w: 0.64 },
  { tag: 'Strategie', sources: ['steam'], w: 0.52 },
  { tag: 'Thriller', sources: ['stremio'], w: 0.44 },
  { tag: 'Nachrichten', sources: ['ynotv'], w: 0.31 },
]

function recentItems(): RecentItemStat[] {
  const ago = (min: number) => new Date(MOCK_EPOCH - min * 60_000).toISOString()
  const base = { cover_url: null }
  return [
    { ...base, id: 1, media_type: 'game', source: 'steam', title: 'Hades II', creator: 'Supergiant Games', last_consumed_at: ago(38), duration_hours_in_range: 14.3, total_hours_all_time: 41.8, progress_percent: 62, tags: ['Roguelike', 'Action'] },
    { ...base, id: 2, media_type: 'movie', source: 'stremio', title: 'Dune: Part Two', creator: 'Denis Villeneuve', last_consumed_at: ago(190), duration_hours_in_range: 1.0, total_hours_all_time: 1.0, progress_percent: 35, tags: ['Science-Fiction'] },
    { ...base, id: 3, media_type: 'music', source: 'spotify', title: 'Selected Ambient Works', creator: 'Aphex Twin', last_consumed_at: ago(260), duration_hours_in_range: 3.6, total_hours_all_time: 12.4, progress_percent: null, tags: ['Ambient', 'Elektronik'] },
    { ...base, id: 4, media_type: 'youtube', source: 'youtube', title: 'Wie Chips gebaut werden', creator: 'Technikwelt', last_consumed_at: ago(520), duration_hours_in_range: 0.7, total_hours_all_time: 0.7, progress_percent: 88, tags: ['Dokumentation'] },
    { ...base, id: 5, media_type: 'series', source: 'stremio', title: 'Severance S02E04', creator: null, last_consumed_at: ago(900), duration_hours_in_range: 0.9, total_hours_all_time: 6.4, progress_percent: 97, tags: ['Thriller', 'Science-Fiction'] },
    { ...base, id: 6, media_type: 'live_tv', source: 'ynotv', title: 'Tagesschau', creator: null, last_consumed_at: ago(1_300), duration_hours_in_range: 2.1, total_hours_all_time: 9.8, progress_percent: null, tags: ['Nachrichten'] },
    { ...base, id: 7, media_type: 'game', source: 'steam', title: 'Slay the Spire', creator: 'Mega Crit', last_consumed_at: ago(1_700), duration_hours_in_range: 5.2, total_hours_all_time: 88.0, progress_percent: 20, tags: ['Roguelike', 'Strategie'] },
  ]
}

export function buildMockOverview(days: RangeDays): OverviewResponse {
  const span = days === 0 ? ALL_TIME_DEMO_DAYS : days
  const today = new Date()
  const daily_activity: DailyActivityPoint[] = []
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setUTCDate(d.getUTCDate() - i)
    daily_activity.push(buildDay(isoDay(d)))
  }

  const totals = new Map<MediaType, number>()
  for (const day of daily_activity) {
    for (const [type, h] of Object.entries(day.breakdown)) {
      totals.set(type as MediaType, (totals.get(type as MediaType) ?? 0) + h)
    }
  }
  const total_hours = round2([...totals.values()].reduce((a, b) => a + b, 0))
  const perTitle: Record<MediaType, number> = { game: 12, movie: 1.8, series: 1.2, music: 0.25, youtube: 0.5, youtube_short: 0.03, live_tv: 2, twitch: 1.5, audiobook: 8, ebook: 6, manga: 3 }

  const by_media_type: MediaTypeBreakdown[] = MEDIA_ORDER.filter((t) => totals.has(t)).map((t) => {
    const hours = round2(totals.get(t) ?? 0)
    return {
      media_type: t,
      hours,
      share_percent: total_hours > 0 ? Math.round((hours / total_hours) * 1000) / 10 : 0,
      titles_count: Math.max(1, Math.round(hours / perTitle[t])),
    }
  })

  let streak = 0
  for (let i = daily_activity.length - 1; i >= 0 && (daily_activity[i]?.total_hours ?? 0) > 0; i--) streak++

  const unique_titles = by_media_type.reduce((a, b) => a + b.titles_count, 0)
  const scale = Math.max(1, span / 7)

  return {
    range_days: days,
    kpis: {
      total_hours,
      active_days: daily_activity.filter((d) => d.total_hours > 0).length,
      current_streak_days: streak,
      unique_titles,
      total_events: Math.round(unique_titles * 3.4),
    },
    live_now: {
      source: 'ynotv',
      media_type: 'live_tv',
      title: 'Tagesschau',
      state: 'playing',
      position_seconds: Math.floor(Date.now() / 1000) % 3000,
      duration_seconds: 0,
    },
    by_media_type,
    daily_activity,
    top_tags: TAG_SEED.map((t) => ({ tag: t.tag, sources: t.sources, weight: round2(t.w * 18 * Math.sqrt(scale)) })),
    recent_items: recentItems(),
  }
}

// ── Collectors (veränderlicher Demo-Zustand, damit "Sync" sichtbar etwas tut) ──

const minutesAgo = (m: number) => new Date(MOCK_EPOCH - m * 60_000).toISOString()

const mockCollectors: CollectorStatus[] = [
  { collector_name: 'steam', status: 'ok', last_run_at: minutesAgo(12), last_success_at: minutesAgo(12), last_error: null },
  { collector_name: 'ynotv', status: 'ok', last_run_at: minutesAgo(3), last_success_at: minutesAgo(3), last_error: null },
  { collector_name: 'spotify', status: 'error', last_run_at: minutesAgo(60), last_success_at: minutesAgo(1_440), last_error: 'Token abgelaufen – neu autorisieren.' },
  { collector_name: 'youtube', status: 'idle', last_run_at: null, last_success_at: null, last_error: null },
]

export const getMockCollectors = (): CollectorStatus[] => mockCollectors.map((c) => ({ ...c }))

export async function mockSync(name: string): Promise<SyncResponse> {
  await new Promise((r) => setTimeout(r, 900))
  const c = mockCollectors.find((x) => x.collector_name === name)
  const now = new Date().toISOString()
  if (!c) return { collector_name: name, status: 'error', items_upserted: 0, events_inserted: 0 }
  c.last_run_at = now
  if (c.collector_name === 'spotify') {
    c.status = 'error' // Demo: dieser Collector scheitert absichtlich, um den Fehlerpfad zu zeigen
    return { collector_name: name, status: 'error', items_upserted: 0, events_inserted: 0 }
  }
  c.status = 'ok'
  c.last_success_at = now
  c.last_error = null
  return { collector_name: name, status: 'ok', items_upserted: 2, events_inserted: 7 }
}
