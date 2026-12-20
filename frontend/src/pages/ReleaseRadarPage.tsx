import { useCallback, useEffect, useState } from 'react'
import { Panel, PanelMessage } from '../components/Panel'
import { Spinner } from '../components/Spinner'
import { errorMessage, getRadar } from '../lib/api'
import { formatRelative } from '../lib/format'
import { useI18n, type Lang, type TranslationKey } from '../lib/i18n'
import { mediaMeta } from '../lib/theme'
import type { RadarItem, RadarResponse } from '../types/api'

type RadarFilter = 'all' | 'series' | 'movie' | 'music' | 'game'

function formatDateLocale(iso: string | null, lang: Lang, fallback?: string): string {
  if (!iso) return fallback || 'TBA'
  const [y, m, d] = iso.slice(0, 10).split('-')
  if (!y || !m || !d) return iso
  return lang === 'en' ? `${y}-${m}-${d}` : `${d}.${m}.${y}`
}

function countdownLabel(iso: string | null, t: (k: TranslationKey) => string): string | null {
  if (!iso) return null
  const target = new Date(`${iso.slice(0, 10)}T00:00:00`).getTime()
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const diffDays = Math.round((target - today) / 86_400_000)
  if (diffDays === 0) return t('radar.today')
  if (diffDays === 1) return t('radar.tomorrow')
  if (diffDays > 1) return `${t('radar.inDaysPrefix')} ${diffDays} ${t('radar.inDaysSuffix')}`
  if (diffDays === -1) return t('radar.yesterday')
  const agoPre = t('radar.agoDaysPrefix')
  return `${agoPre ? `${agoPre} ` : ''}${Math.abs(diffDays)} ${t('radar.agoDaysSuffix')}`
}

export default function ReleaseRadarPage() {
  const { t, mediaLabel } = useI18n()
  const [data, setData] = useState<RadarResponse | null>(null)
  const [filter, setFilter] = useState<RadarFilter>('all')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await getRadar(false)
        if (cancelled) return
        setData(res)
        setError(null)
      } catch (err) {
        if (!cancelled) setError(errorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    setError(null)
    try {
      const res = await getRadar(true)
      setData(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setRefreshing(false)
    }
  }, [])

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-ink-3">
        <span className="flex items-center gap-2.5">
          <Spinner />
          {t('radar.loading')}
        </span>
      </div>
    )
  }

  const items = (data?.items ?? []).filter((it) => filter === 'all' || it.media_type === filter)
  const upcoming = items.filter((it) => it.status === 'upcoming' && it.release_date)
  const recent = items.filter((it) => it.status === 'recent' && it.release_date)
  const tba = items.filter((it) => !it.release_date)

  const counts = data?.counts ?? { total: 0, series: 0, movie: 0, music: 0, game: 0 }

  const filterButtons: ReadonlyArray<readonly [RadarFilter, string]> = [
    ['all', `${t('radar.all')} (${counts.total})`],
    ['series', `${mediaLabel('series')} (${counts.series})`],
    ['movie', `${mediaLabel('movie')} (${counts.movie})`],
    ['music', `${mediaLabel('music')} (${counts.music})`],
    ['game', `${mediaLabel('game')} (${counts.game})`],
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Kopfzeile */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterButtons.map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`num rounded-sm border px-2.5 py-1 text-xs ${
                filter === val
                  ? 'border-accent/70 bg-raised text-ink'
                  : 'border-hairline bg-canvas text-ink-2 hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {data?.updated_at && (
            <span className="num text-xs text-ink-3">
              {t('radar.updated')} {formatRelative(data.updated_at)}
            </span>
          )}
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void refresh()}
            className="inline-flex items-center gap-2 rounded-sm border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-raised disabled:opacity-60"
          >
            {refreshing ? <Spinner /> : null}
            <span>{refreshing ? t('radar.checking') : t('radar.refresh')}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-sm border border-accent/60 bg-accent/10 px-4 py-2.5 text-xs text-ink">{error}</div>
      )}

      {items.length === 0 ? (
        <Panel title="Release Radar">
          <PanelMessage>{t('radar.empty')}</PanelMessage>
        </Panel>
      ) : (
        <div className="space-y-5">
          {upcoming.length > 0 && (
            <Panel title={t('radar.upcomingTitle')} note={`${upcoming.length} ${t('radar.withFixedDate')}`}>
              <RadarList items={upcoming} />
            </Panel>
          )}
          {recent.length > 0 && (
            <Panel title={t('radar.recentTitle')} note={`${recent.length} ${t('radar.releases')}`}>
              <RadarList items={recent} />
            </Panel>
          )}
          {tba.length > 0 && (
            <Panel title={t('radar.tbaTitle')} note={`${tba.length} ${t('radar.withoutFixedDate')}`}>
              <RadarList items={tba} />
            </Panel>
          )}
        </div>
      )}
    </div>
  )
}

function RadarList({ items }: { items: RadarItem[] }) {
  return (
    <ul className="divide-y divide-hairline">
      {items.map((item, idx) => (
        <RadarRow key={`${item.media_type}-${item.title}-${idx}`} item={item} />
      ))}
    </ul>
  )
}

function RadarRow({ item }: { item: RadarItem }) {
  const { lang, t } = useI18n()
  const [failed, setFailed] = useState(false)
  const meta = mediaMeta(item.media_type)
  const cd = countdownLabel(item.release_date, t)

  return (
    <li className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
      <div className="flex h-14 w-24 shrink-0 items-center justify-center">
        {item.cover_url && !failed ? (
          <img
            src={item.cover_url}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className={`rounded-[3px] border border-hairline/70 object-cover ${
              item.media_type === 'game' ? 'h-11 w-[94px]' : item.media_type === 'music' ? 'size-12' : 'h-14 w-10'
            }`}
          />
        ) : (
          <div
            className="flex h-12 w-12 items-center justify-center rounded-[3px] bg-raised text-sm font-medium text-ink-3"
            style={{ borderLeft: `2px solid ${meta.color}` }}
          >
            {item.title.trim().charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
            {item.source_label}
          </span>
          {item.genre_match && (
            <span className="rounded-[2px] border border-accent/50 bg-accent/10 px-1.5 py-0.5 text-[10px] text-ink">
              {t('radar.genreMatch')}
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-sm font-medium text-ink">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noreferrer" className="hover:underline">
              {item.title}
            </a>
          ) : (
            item.title
          )}
        </p>
        <p className="truncate text-xs text-ink-3">{item.subtitle}</p>
      </div>

      <div className="num shrink-0 text-right text-xs">
        <p className="text-ink">{formatDateLocale(item.release_date, lang, item.display_date)}</p>
        {cd && <p className="text-ink-3">{cd}</p>}
      </div>
    </li>
  )
}