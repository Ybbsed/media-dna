import { useCallback, useEffect, useState } from 'react'
import { Panel, PanelMessage } from '../components/Panel'
import { Spinner } from '../components/Spinner'
import { errorMessage, getReview } from '../lib/api'
import { formatHours, formatHoursAsDuration, formatInt, formatPercent } from '../lib/format'
import { mediaMeta } from '../lib/theme'
import type { RangeDays, ReviewResponse } from '../types/api'
import DiscordPage from './DiscordPage'

type PeriodSelection = { kind: 'year'; year: number } | { kind: 'days'; days: RangeDays }
type MusicTab = 'songs' | 'artists'
type ScreenTab = 'games' | 'series' | 'movies' | 'youtube'
type ThumbVariant = 'music' | 'game' | 'poster'

const QUICK_RANGES: ReadonlyArray<{ days: RangeDays; label: string }> = [
  { days: 30, label: '30d' },
  { days: 90, label: '90d' },
  { days: 0, label: 'All-Time' },
]

function formatCalendarDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}.${m}.${y}`
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-')
  const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']
  const idx = Number(m) - 1
  return y && idx >= 0 && idx < 12 ? `${months[idx]} ${y.slice(2)}` : ym
}

export default function ReviewPage() {
  const [period, setPeriod] = useState<PeriodSelection>({ kind: 'year', year: new Date().getFullYear() })
  const [data, setData] = useState<ReviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [musicTab, setMusicTab] = useState<MusicTab>('songs')
  const [screenTab, setScreenTab] = useState<ScreenTab>('games')

  const load = useCallback(async (sel: PeriodSelection) => {
    setLoading(true)
    setError(null)
    try {
      const res = await getReview(sel.kind === 'year' ? { year: sel.year } : { days: sel.days })
      setData(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(period)
  }, [period, load])

  useEffect(() => {
    if (!data) return
    const counts: Record<ScreenTab, number> = {
      games: data.top_games.length,
      series: data.top_series.length,
      movies: data.top_movies.length,
      youtube: data.top_youtube_channels.length,
    }
    if (counts[screenTab] === 0) {
      const firstNonEmpty = (['games', 'series', 'movies', 'youtube'] as ScreenTab[]).find((k) => counts[k] > 0)
      if (firstNonEmpty) setScreenTab(firstNonEmpty)
    }
  }, [data, screenTab])

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-ink-3">
        <span className="flex items-center gap-2.5">
          <Spinner />
          Lade Recap …
        </span>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-ink">Recap konnte nicht geladen werden.</p>
        <p className="mt-2 text-xs text-ink-3">{error}</p>
        <button
          type="button"
          onClick={() => void load(period)}
          className="mt-4 rounded-sm border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-raised"
        >
          Erneut versuchen
        </button>
      </div>
    )
  }

  if (!data) return null

  const { summary } = data
  const years = data.available_years
  const maxMonthHours = Math.max(...data.monthly_activity.map((m) => m.hours), 0.1)

  return (
    <div className="mx-auto max-w-6xl space-y-5" aria-busy={loading}>
      {/* Zeitraum-Umschalter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface px-5 py-3.5">
        <div>
          <p className="text-sm font-medium text-ink">Recap · {data.period_label}</p>
          <p className="num text-xs text-ink-3">
            {formatInt(summary.unique_titles)} Titel · {formatInt(summary.total_events)} Events
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {years.length > 0 && (
            <div className="flex rounded-sm border border-hairline p-0.5">
              {years.map((yr) => {
                const active = period.kind === 'year' && period.year === yr
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setPeriod({ kind: 'year', year: yr })}
                    className={`num rounded-[2px] px-2.5 py-1 text-xs ${
                      active ? 'bg-accent text-ink' : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    {yr}
                  </button>
                )
              })}
            </div>
          )}

          <div className="flex rounded-sm border border-hairline p-0.5">
            {QUICK_RANGES.map((r) => {
              const active = period.kind === 'days' && period.days === r.days
              return (
                <button
                  key={r.days}
                  type="button"
                  onClick={() => setPeriod({ kind: 'days', days: r.days })}
                  className={`num rounded-[2px] px-2.5 py-1 text-xs ${
                    active ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  {r.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-sm border border-accent/50 bg-accent/10 px-4 py-2.5 text-xs text-ink">{error}</div>
      )}

      {/* 4 kompakte Highlight-Karten */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Gesamtzeit"
          value={formatHours(summary.total_hours)}
          sub={`Ø ${formatHours(summary.avg_hours_per_active_day)} pro aktivem Tag`}
        />
        <StatCard
          label="Längste Streak"
          value={`${formatInt(summary.longest_streak_days)} Tage`}
          sub={`${formatInt(summary.active_days)} aktive Tage im Zeitraum`}
        />
        <StatCard
          label="Aktivster Tag"
          value={summary.busiest_day ? formatCalendarDate(summary.busiest_day.date) : '–'}
          sub={
            summary.busiest_day
              ? `${formatHours(summary.busiest_day.hours)} · ${formatInt(summary.busiest_day.events)} Events`
              : 'Keine Daten'
          }
        />
        <StatCard
          label="Prime Time"
          value={summary.peak_hour ? summary.peak_hour.label : '–'}
          sub={summary.peak_weekday ? `Stärkster Tag: ${summary.peak_weekday.label}` : 'Keine Daten'}
        />
      </div>

      {/* Haupt-Rankings */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Musik"
          note={
            <div className="flex rounded-sm border border-hairline p-0.5">
              <TabPill active={musicTab === 'songs'} onClick={() => setMusicTab('songs')}>
                Top Songs
              </TabPill>
              <TabPill active={musicTab === 'artists'} onClick={() => setMusicTab('artists')}>
                Top Artists
              </TabPill>
            </div>
          }
        >
          {musicTab === 'songs' ? (
            data.top_songs.length === 0 ? (
              <PanelMessage>Keine Musik-Scrobbles in diesem Zeitraum.</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_songs.map((s, idx) => (
                  <li key={`${s.creator}-${s.title}-${idx}`} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <Thumb url={s.cover_url} fallback={s.title} accent={mediaMeta('music').color} variant="music" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{s.title}</p>
                      <p className="truncate text-xs text-ink-3">{s.creator}</p>
                    </div>
                    <div className="num shrink-0 text-right text-xs">
                      <p className="text-ink">{formatInt(s.plays)}×</p>
                      <p className="text-ink-3">{formatHoursAsDuration(s.hours)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )
          ) : data.top_artists.length === 0 ? (
            <PanelMessage>Keine Artists in diesem Zeitraum.</PanelMessage>
          ) : (
            <ol className="divide-y divide-hairline">
              {data.top_artists.map((a, idx) => (
                <li key={a.artist} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                  <Thumb url={a.cover_url} fallback={a.artist} accent={mediaMeta('music').color} variant="music" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-ink">{a.artist}</p>
                    <p className="num text-xs text-ink-3">{formatInt(a.unique_tracks)} verschiedene Tracks</p>
                  </div>
                  <div className="num shrink-0 text-right text-xs">
                    <p className="text-ink">{formatInt(a.plays)} Plays</p>
                    <p className="text-ink-3">{formatHours(a.hours)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel
          title="Games & Screen"
          note={
            <div className="flex flex-wrap rounded-sm border border-hairline p-0.5">
              <TabPill active={screenTab === 'games'} onClick={() => setScreenTab('games')}>
                Games
              </TabPill>
              <TabPill active={screenTab === 'series'} onClick={() => setScreenTab('series')}>
                Serien
              </TabPill>
              <TabPill active={screenTab === 'movies'} onClick={() => setScreenTab('movies')}>
                Filme
              </TabPill>
              <TabPill active={screenTab === 'youtube'} onClick={() => setScreenTab('youtube')}>
                YouTube
              </TabPill>
            </div>
          }
        >
          {screenTab === 'games' && (
            data.top_games.length === 0 ? (
              <PanelMessage>Keine Spiele-Sessions in diesem Zeitraum.</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_games.map((g, idx) => (
                  <li key={g.title} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <Thumb url={g.cover_url} fallback={g.title} accent={mediaMeta('game').color} variant="game" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{g.title}</p>
                      <p className="num text-xs text-ink-3">
                        {g.achievement_percent != null ? `${formatPercent(g.achievement_percent)} Achievements` : `${formatInt(g.sessions)} Einträge`}
                      </p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHours(g.hours)}</span>
                  </li>
                ))}
              </ol>
            )
          )}

          {screenTab === 'series' && (
            data.top_series.length === 0 ? (
              <PanelMessage>Keine Serien in diesem Zeitraum.</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_series.map((s, idx) => (
                  <li key={s.title} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <Thumb url={s.cover_url} fallback={s.title} accent={mediaMeta('series').color} variant="poster" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{s.title}</p>
                      <p className="num text-xs text-ink-3">{formatInt(s.views)} Aufrufe</p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHoursAsDuration(s.hours)}</span>
                  </li>
                ))}
              </ol>
            )
          )}

          {screenTab === 'movies' && (
            data.top_movies.length === 0 ? (
              <PanelMessage>Keine Filme in diesem Zeitraum.</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_movies.map((m, idx) => (
                  <li key={m.title} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <Thumb url={m.cover_url} fallback={m.title} accent={mediaMeta('movie').color} variant="poster" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{m.title}</p>
                      <p className="num text-xs text-ink-3">
                        {m.progress_percent != null ? `${formatPercent(m.progress_percent)} gesehen` : `${formatInt(m.views)}×`}
                      </p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHoursAsDuration(m.hours)}</span>
                  </li>
                ))}
              </ol>
            )
          )}

          {screenTab === 'youtube' && (
            data.top_youtube_channels.length === 0 ? (
              <PanelMessage>Keine YouTube-Kanäle in diesem Zeitraum.</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_youtube_channels.map((ch, idx) => (
                  <li key={ch.channel} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{ch.channel}</p>
                      <p className="num text-xs text-ink-3">
                        {formatInt(ch.views)} Views · {formatInt(ch.unique_videos)} Videos
                      </p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHoursAsDuration(ch.hours)}</span>
                  </li>
                ))}
              </ol>
            )
          )}
        </Panel>
      </div>

      {/* Unterer Block */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Medien-Mix & Genres">
          {data.by_media_type.length === 0 ? (
            <PanelMessage>Keine Daten für diesen Zeitraum.</PanelMessage>
          ) : (
            <div className="space-y-4">
              <ul className="space-y-2.5">
                {data.by_media_type.map((m) => {
                  const meta = mediaMeta(m.media_type)
                  return (
                    <li key={m.media_type} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="flex items-center gap-2 text-ink">
                          <span className="size-2 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
                          {meta.label}
                          <span className="num text-ink-3">({formatInt(m.unique_titles)})</span>
                        </span>
                        <span className="num text-ink-2">
                          {formatHours(m.hours)} · {formatPercent(m.share_percent)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.min(100, Math.max(1, m.share_percent))}%`, backgroundColor: meta.color }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>

              {data.top_genres.length > 0 && (
                <div className="border-t border-hairline pt-3.5">
                  <p className="mb-2 text-[11px] uppercase tracking-[0.12em] text-ink-3">Top Genres & Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {data.top_genres.map((g) => (
                      <span
                        key={g.tag}
                        className="rounded-sm border border-hairline bg-raised px-2 py-0.5 text-xs text-ink-2"
                      >
                        {g.tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>

        <Panel title="Monatsverlauf" note="Stunden pro Monat">
          {data.monthly_activity.length === 0 ? (
            <PanelMessage>Keine Monatsdaten vorhanden.</PanelMessage>
          ) : (
            <div className="flex h-48 items-end gap-1.5 pt-4">
              {data.monthly_activity.map((m) => {
                const pct = Math.max(4, Math.round((m.hours / maxMonthHours) * 100))
                return (
                  <div key={m.month} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                    <span className="num text-[10px] text-ink-3 opacity-0 transition-opacity group-hover:opacity-100">
                      {formatHours(m.hours)}
                    </span>
                    <div className="flex w-full flex-1 items-end">
                      <div
                        className="w-full rounded-t-[2px] bg-accent/80 transition-colors group-hover:bg-accent"
                        style={{ height: `${pct}%` }}
                        title={`${formatMonthLabel(m.month)}: ${formatHours(m.hours)} (${formatInt(m.events)} Events)`}
                      />
                    </div>
                    <span className="num truncate text-[10px] text-ink-3">{formatMonthLabel(m.month)}</span>
                  </div>
                )
              })}
            </div>
          )}
        </Panel>
      </div>

      {/* Discord Recap direkt integriert */}
      <div className="border-t border-hairline pt-6">
        <DiscordPage embedded />
      </div>
    </div>
  )
}

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-md border border-hairline bg-surface px-4 py-3.5">
      <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">{label}</p>
      <p className="num mt-1.5 truncate text-xl font-semibold text-ink">{value}</p>
      <p className="num mt-1 truncate text-xs text-ink-3">{sub}</p>
    </div>
  )
}

function TabPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-[2px] px-2 py-0.5 text-[11px] ${
        active ? 'bg-raised text-ink' : 'text-ink-3 hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

function Thumb({
  url,
  fallback,
  accent,
  variant,
}: {
  url: string | null
  fallback: string
  accent: string
  variant: ThumbVariant
}) {
  const [failed, setFailed] = useState(false)

  if (variant === 'music') {
    if (url && !failed) {
      return (
        <img
          src={url}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="size-10 shrink-0 rounded-[3px] border border-hairline/70 object-cover"
        />
      )
    }
    return (
      <div
        className="flex size-10 shrink-0 items-center justify-center rounded-[3px] bg-raised text-xs font-medium text-ink-3"
        style={{ borderLeft: `2px solid ${accent}` }}
        aria-hidden
      >
        {fallback.trim().charAt(0).toUpperCase()}
      </div>
    )
  }

  const boxClass = variant === 'game' ? 'h-10 w-[88px]' : 'h-12 w-9'
  const imgClass =
    variant === 'game'
      ? 'max-h-10 max-w-full rounded-[3px] border border-hairline/70 object-contain'
      : 'max-h-12 max-w-full rounded-[3px] border border-hairline/70 object-contain'

  return (
    <div className={`flex ${boxClass} shrink-0 items-center justify-center`}>
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} className={imgClass} />
      ) : (
        <div
          className={`flex ${boxClass} items-center justify-center rounded-[3px] bg-raised text-xs font-medium text-ink-3`}
          style={{ borderLeft: `2px solid ${accent}` }}
          aria-hidden
        >
          {fallback.trim().charAt(0).toUpperCase()}
        </div>
      )}
    </div>
  )
}