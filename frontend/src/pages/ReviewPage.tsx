import { useEffect, useState } from 'react'
import { Panel, PanelMessage } from '../components/Panel'
import { Spinner } from '../components/Spinner'
import { ActivityHeatmap } from '../components/charts/ActivityHeatmap'
import { errorMessage, getReview } from '../lib/api'
import { formatHours, formatHoursAsDuration, formatInt, formatPercent } from '../lib/format'
import { useI18n, type Lang } from '../lib/i18n'
import { mediaMeta } from '../lib/theme'
import type { RangeDays, ReviewResponse } from '../types/api'
import DiscordPage from './DiscordPage'

type PeriodSelection = { kind: 'year'; year: number } | { kind: 'days'; days: RangeDays }
type MusicTab = 'songs' | 'artists'
type ScreenTab = 'games' | 'series' | 'movies' | 'youtube'
type ThumbVariant = 'music' | 'game' | 'poster'

const CURRENT_YEAR = new Date().getFullYear()

const WEEKDAYS_FULL: Record<Lang, readonly string[]> = {
  de: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
}

const MONTHS_SHORT: Record<Lang, readonly string[]> = {
  de: ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
}

function formatCalendarDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return lang === 'en' ? `${y}-${m}-${d}` : `${d}.${m}.${y}`
}

function formatMonthLabel(ym: string, lang: Lang): string {
  const [y, m] = ym.split('-')
  const idx = Number(m) - 1
  return y && idx >= 0 && idx < 12 ? `${MONTHS_SHORT[lang][idx]} ${y.slice(2)}` : ym
}

export default function ReviewPage() {
  const { lang, t, mediaLabel } = useI18n()
  const [period, setPeriod] = useState<PeriodSelection>({ kind: 'year', year: CURRENT_YEAR })
  const [data, setData] = useState<ReviewResponse | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [musicTab, setMusicTab] = useState<MusicTab>('songs')
  const [screenTab, setScreenTab] = useState<ScreenTab>('games')

  const reqKey = `${period.kind === 'year' ? `y:${period.year}` : `d:${period.days}`}:${reloadTick}`
  const loading = loadedKey !== reqKey

  const quickRanges: ReadonlyArray<{ days: RangeDays; label: string }> = [
    { days: 30, label: '30d' },
    { days: 90, label: '90d' },
    { days: 0, label: t('review.allTime') },
  ]

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await getReview(period.kind === 'year' ? { year: period.year } : { days: period.days })
        if (cancelled) return
        setData(res)
        setError(null)
      } catch (err) {
        if (!cancelled) setError(errorMessage(err))
      } finally {
        if (!cancelled) setLoadedKey(reqKey)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [period, reqKey])

  const activeScreenTab: ScreenTab = (() => {
    if (!data) return screenTab
    const counts: Record<ScreenTab, number> = {
      games: data.top_games.length,
      series: data.top_series.length,
      movies: data.top_movies.length,
      youtube: data.top_youtube_channels.length,
    }
    if (counts[screenTab] > 0) return screenTab
    return (['games', 'series', 'movies', 'youtube'] as ScreenTab[]).find((k) => counts[k] > 0) ?? screenTab
  })()

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-ink-3">
        <span className="flex items-center gap-2.5">
          <Spinner />
          {t('review.loading')}
        </span>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-ink">{t('review.loadError')}</p>
        <p className="mt-2 text-xs text-ink-3">{error}</p>
        <button
          type="button"
          onClick={() => setReloadTick((n) => n + 1)}
          className="mt-4 rounded-sm border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-raised"
        >
          {t('review.retry')}
        </button>
      </div>
    )
  }

  if (!data) return null

  const { summary } = data
  const years = data.available_years
  const maxMonthHours = Math.max(...data.monthly_activity.map((m) => m.hours), 0.1)
  const twitch = data.twitch_recap
  const obsessions = data.cross_media_obsessions ?? []
  const maxCatHours = Math.max(...(twitch?.top_categories.map((c) => c.hours) ?? [0.1]), 0.1)

  const periodDisplay =
    period.kind === 'year'
      ? `${t('review.yearPrefix')} ${period.year}`
      : period.days === 0
        ? t('review.allTime')
        : `${t('review.lastDaysPrefix')} ${period.days} ${t('review.lastDaysSuffix')}`

  const peakWeekdayLabel =
    summary.peak_weekday != null
      ? WEEKDAYS_FULL[lang][summary.peak_weekday.day_index] ?? summary.peak_weekday.label
      : null

  return (
    <div className="mx-auto max-w-6xl space-y-5" aria-busy={loading}>
      {/* Zeitraum-Umschalter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface px-5 py-3.5">
        <div>
          <p className="text-sm font-medium text-ink">Recap · {periodDisplay}</p>
          <p className="num text-xs text-ink-3">
            {formatInt(summary.unique_titles)} {t('review.titles')} · {formatInt(summary.total_events)} {t('review.events')}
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
            {quickRanges.map((r) => {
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
          label={t('review.totalTime')}
          value={formatHours(summary.total_hours)}
          sub={`Ø ${formatHours(summary.avg_hours_per_active_day)} ${t('review.avgActiveDay')}`}
        />
        <StatCard
          label={t('review.longestStreak')}
          value={`${formatInt(summary.longest_streak_days)} ${t('review.days')}`}
          sub={`${formatInt(summary.active_days)} ${t('review.activeDaysInPeriod')}`}
        />
        <StatCard
          label={t('review.busiestDay')}
          value={summary.busiest_day ? formatCalendarDate(summary.busiest_day.date, lang) : '–'}
          sub={
            summary.busiest_day
              ? `${formatHours(summary.busiest_day.hours)} · ${formatInt(summary.busiest_day.events)} ${t('review.events')}`
              : t('review.noData')
          }
        />
        <StatCard
          label={t('review.primeTime')}
          value={summary.peak_hour ? summary.peak_hour.label : '–'}
          sub={peakWeekdayLabel ? `${t('review.strongestDay')}: ${peakWeekdayLabel}` : t('review.noData')}
        />
      </div>

      {/* Dedizierte Twitch-Recap-Kachel */}
      <Panel
        title={t('twitchRecap.title')}
        note={
          <span className="inline-flex items-center gap-1.5 text-[#9146FF]">
            <span className="size-2 rounded-full bg-[#9146FF]" />
            <span className="num">
              {twitch ? formatHoursAsDuration(twitch.total_hours) : '0 min'}
            </span>
          </span>
        }
      >
        {!twitch || twitch.total_sessions === 0 ? (
          <PanelMessage>{t('twitchRecap.empty')}</PanelMessage>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-sm border border-[#9146FF]/30 bg-canvas px-3.5 py-2.5">
                <p className="text-[11px] uppercase tracking-wider text-ink-3">{t('twitchRecap.watchtime')}</p>
                <p className="num mt-1 text-lg font-semibold text-ink">{formatHoursAsDuration(twitch.total_hours)}</p>
                <p className="num text-xs text-ink-3">
                  {formatInt(twitch.total_sessions)} {t('twitchRecap.sessions')}
                </p>
              </div>
              <div className="rounded-sm border border-hairline bg-canvas px-3.5 py-2.5">
                <p className="text-[11px] uppercase tracking-wider text-ink-3">{t('twitchRecap.streamers')}</p>
                <p className="num mt-1 text-lg font-semibold text-ink">{formatInt(twitch.unique_streamers)}</p>
                <p className="num text-xs text-ink-3">
                  {formatInt(twitch.unique_categories)} {t('twitchRecap.categories')}
                </p>
              </div>
              <div className="col-span-2 rounded-sm border border-hairline bg-canvas px-3.5 py-2.5">
                <p className="text-[11px] uppercase tracking-wider text-ink-3">{t('twitchRecap.longestSession')}</p>
                {twitch.longest_session ? (
                  <>
                    <p className="mt-1 truncate text-sm font-semibold text-ink">
                      <span className="text-[#a970ff]">{twitch.longest_session.streamer}</span>
                      <span className="num ml-2 text-ink">
                        {formatHoursAsDuration(twitch.longest_session.hours)}
                      </span>
                    </p>
                    <p className="truncate text-xs text-ink-3">
                      {twitch.longest_session.category ? `${twitch.longest_session.category} · ` : ''}
                      {formatCalendarDate(twitch.longest_session.date, lang)}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-ink-3">–</p>
                )}
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <p className="mb-2.5 text-[11px] uppercase tracking-[0.12em] text-ink-3">
                  {t('twitchRecap.topStreamers')}
                </p>
                <ol className="divide-y divide-hairline">
                  {twitch.top_streamers.map((st, idx) => (
                    <li key={st.streamer} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                      <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                      <Thumb url={st.cover_url} fallback={st.streamer} accent="#9146FF" variant="music" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-ink">{st.streamer}</p>
                        <p className="truncate text-xs text-ink-3">
                          {st.top_category ? `${st.top_category} · ` : ''}
                          {formatInt(st.sessions)} {t('twitchRecap.sessions')}
                        </p>
                      </div>
                      <span className="num shrink-0 text-xs text-ink">{formatHoursAsDuration(st.hours)}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div>
                <p className="mb-2.5 text-[11px] uppercase tracking-[0.12em] text-ink-3">
                  {t('twitchRecap.topCategories')}
                </p>
                {twitch.top_categories.length === 0 ? (
                  <p className="text-xs text-ink-3">{t('review.noData')}</p>
                ) : (
                  <ul className="space-y-2.5">
                    {twitch.top_categories.map((cat) => {
                      const pct = Math.max(4, Math.round((cat.hours / maxCatHours) * 100))
                      return (
                        <li key={cat.category} className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="truncate text-ink">
                              {cat.category}
                              <span className="num ml-1.5 text-ink-3">
                                ({formatInt(cat.streamers_count)} {t('twitchRecap.streamers')})
                              </span>
                            </span>
                            <span className="num shrink-0 text-ink-2">{formatHoursAsDuration(cat.hours)}</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                            <div
                              className="h-full rounded-full bg-[#9146FF]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </Panel>

      {/* Cross-Media Obsession Score */}
      <Panel title={t('obsession.title')} note={t('obsession.note')}>
        {obsessions.length === 0 ? (
          <PanelMessage>{t('obsession.empty')}</PanelMessage>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {obsessions.map((obs, idx) => {
              const totalBar = obs.breakdown.reduce((acc, b) => acc + Math.max(b.hours, 0.05), 0) || 1
              return (
                <div
                  key={obs.subject}
                  className="flex flex-col justify-between gap-3 rounded-sm border border-hairline bg-canvas p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <span className="num w-4 shrink-0 text-xs text-ink-3">{idx + 1}</span>
                    <Thumb
                      url={obs.cover_url}
                      fallback={obs.subject}
                      accent={mediaMeta(obs.breakdown[0]?.media_type ?? 'game').color}
                      variant="music"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{obs.subject}</p>
                      <p className="num text-xs text-ink-3">
                        {formatHoursAsDuration(obs.total_hours)} · {obs.media_count} {t('obsession.mediaTypes')} ·{' '}
                        {formatInt(obs.total_events)} {t('review.events')}
                      </p>
                    </div>
                    <div className="shrink-0 rounded-sm border border-accent/50 bg-accent/15 px-2.5 py-1 text-right">
                      <span className="num text-sm font-semibold text-ink">{obs.score}</span>
                      <span className="num text-[10px] text-ink-3">/100</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                      {obs.breakdown.map((b) => {
                        const pct = Math.max(4, (Math.max(b.hours, 0.05) / totalBar) * 100)
                        return (
                          <div
                            key={b.media_type}
                            style={{ width: `${pct}%`, backgroundColor: mediaMeta(b.media_type).color }}
                            title={`${mediaLabel(b.media_type)}: ${formatHoursAsDuration(b.hours)}`}
                          />
                        )
                      })}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {obs.breakdown.map((b) => (
                        <span
                          key={b.media_type}
                          className="inline-flex items-center gap-1 rounded-sm border border-hairline bg-surface px-1.5 py-0.5 text-[11px] text-ink-2"
                        >
                          <span
                            className="size-1.5 rounded-full"
                            style={{ backgroundColor: mediaMeta(b.media_type).color }}
                          />
                          <span>{mediaLabel(b.media_type)}</span>
                          <span className="num text-ink-3">
                            {b.hours > 0 ? formatHoursAsDuration(b.hours) : `${formatInt(b.events)}×`}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      {/* Haupt-Rankings */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title={t('review.music')}
          note={
            <div className="flex rounded-sm border border-hairline p-0.5">
              <TabPill active={musicTab === 'songs'} onClick={() => setMusicTab('songs')}>
                {t('review.topSongs')}
              </TabPill>
              <TabPill active={musicTab === 'artists'} onClick={() => setMusicTab('artists')}>
                {t('review.topArtists')}
              </TabPill>
            </div>
          }
        >
          {musicTab === 'songs' ? (
            data.top_songs.length === 0 ? (
              <PanelMessage>{t('review.emptyMusic')}</PanelMessage>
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
            <PanelMessage>{t('review.emptyArtists')}</PanelMessage>
          ) : (
            <ol className="divide-y divide-hairline">
              {data.top_artists.map((a, idx) => (
                <li key={a.artist} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                  <Thumb url={a.cover_url} fallback={a.artist} accent={mediaMeta('music').color} variant="music" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-ink">{a.artist}</p>
                    <p className="num text-xs text-ink-3">
                      {formatInt(a.unique_tracks)} {t('review.uniqueTracks')}
                    </p>
                  </div>
                  <div className="num shrink-0 text-right text-xs">
                    <p className="text-ink">
                      {formatInt(a.plays)} {t('review.plays')}
                    </p>
                    <p className="text-ink-3">{formatHours(a.hours)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel
          title={t('review.gamesScreen')}
          note={
            <div className="flex flex-wrap rounded-sm border border-hairline p-0.5">
              <TabPill active={activeScreenTab === 'games'} onClick={() => setScreenTab('games')}>
                {mediaLabel('game')}
              </TabPill>
              <TabPill active={activeScreenTab === 'series'} onClick={() => setScreenTab('series')}>
                {mediaLabel('series')}
              </TabPill>
              <TabPill active={activeScreenTab === 'movies'} onClick={() => setScreenTab('movies')}>
                {mediaLabel('movie')}
              </TabPill>
              <TabPill active={activeScreenTab === 'youtube'} onClick={() => setScreenTab('youtube')}>
                {mediaLabel('youtube')}
              </TabPill>
            </div>
          }
        >
          {activeScreenTab === 'games' &&
            (data.top_games.length === 0 ? (
              <PanelMessage>{t('review.emptyGames')}</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_games.map((g, idx) => (
                  <li key={g.title} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <Thumb url={g.cover_url} fallback={g.title} accent={mediaMeta('game').color} variant="game" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{g.title}</p>
                      <p className="num text-xs text-ink-3">
                        {g.achievement_percent != null
                          ? `${formatPercent(g.achievement_percent)} ${t('review.achievements')}`
                          : `${formatInt(g.sessions)} ${t('review.entries')}`}
                      </p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHours(g.hours)}</span>
                  </li>
                ))}
              </ol>
            ))}

          {activeScreenTab === 'series' &&
            (data.top_series.length === 0 ? (
              <PanelMessage>{t('review.emptySeries')}</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_series.map((s, idx) => (
                  <li key={s.title} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <Thumb url={s.cover_url} fallback={s.title} accent={mediaMeta('series').color} variant="poster" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{s.title}</p>
                      <p className="num text-xs text-ink-3">
                        {formatInt(s.views)} {t('review.views')}
                      </p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHoursAsDuration(s.hours)}</span>
                  </li>
                ))}
              </ol>
            ))}

          {activeScreenTab === 'movies' &&
            (data.top_movies.length === 0 ? (
              <PanelMessage>{t('review.emptyMovies')}</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_movies.map((m, idx) => (
                  <li key={m.title} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <Thumb url={m.cover_url} fallback={m.title} accent={mediaMeta('movie').color} variant="poster" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{m.title}</p>
                      <p className="num text-xs text-ink-3">
                        {m.progress_percent != null
                          ? `${formatPercent(m.progress_percent)} ${t('review.watched')}`
                          : `${formatInt(m.views)}×`}
                      </p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHoursAsDuration(m.hours)}</span>
                  </li>
                ))}
              </ol>
            ))}

          {activeScreenTab === 'youtube' &&
            (data.top_youtube_channels.length === 0 ? (
              <PanelMessage>{t('review.emptyYoutube')}</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_youtube_channels.map((ch, idx) => (
                  <li key={ch.channel} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="num w-5 shrink-0 text-right text-xs text-ink-3">{idx + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{ch.channel}</p>
                      <p className="num text-xs text-ink-3">
                        {formatInt(ch.views)} {t('review.views')} · {formatInt(ch.unique_videos)} {t('review.videos')}
                      </p>
                    </div>
                    <span className="num shrink-0 text-xs text-ink">{formatHoursAsDuration(ch.hours)}</span>
                  </li>
                ))}
              </ol>
            ))}
        </Panel>
      </div>

      {/* 24x7 Heatmap */}
      <Panel title={t('heatmap.title')}>
        <ActivityHeatmap cells={data.hourly_heatmap ?? []} />
      </Panel>

      {/* Unterer Block */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={t('review.mediaMix')}>
          {data.by_media_type.length === 0 ? (
            <PanelMessage>{t('review.emptyPeriod')}</PanelMessage>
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
                          {mediaLabel(m.media_type)}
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
                  <p className="mb-2 text-[11px] uppercase tracking-[0.12em] text-ink-3">{t('review.topGenres')}</p>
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

        <Panel title={t('review.monthly')} note={t('review.hoursPerMonth')}>
          {data.monthly_activity.length === 0 ? (
            <PanelMessage>{t('review.emptyMonthly')}</PanelMessage>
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
                        title={`${formatMonthLabel(m.month, lang)}: ${formatHours(m.hours)} (${formatInt(m.events)} ${t('review.events')})`}
                      />
                    </div>
                    <span className="num truncate text-[10px] text-ink-3">{formatMonthLabel(m.month, lang)}</span>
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