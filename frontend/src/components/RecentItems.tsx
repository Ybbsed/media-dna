import { useEffect, useState } from 'react'
import type { RecentItemStat } from '../types/api'
import { clampPercent, formatHoursAsDuration, formatInt, formatPercent, formatRelative } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { mediaMeta } from '../lib/theme'
import { SourceBadge } from './Badge'

const PAGE_STEP = 50
const DONE_COLOR = '#10B981'

function Cover({ item }: { item: RecentItemStat }) {
  const [failed, setFailed] = useState(false)
  const color = mediaMeta(item.media_type).color

  if (item.cover_url && !failed) {
    let imgClass = 'max-h-16 max-w-full rounded-[3px] border border-hairline/70 object-contain'

    if (item.media_type === 'movie' || item.media_type === 'series') {
      imgClass = 'h-16 w-auto max-w-full rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'youtube') {
      imgClass = 'w-[72px] aspect-video rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'youtube_short') {
      imgClass = 'h-16 aspect-[9/16] rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'music') {
      imgClass = 'size-14 rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'game') {
      imgClass = 'w-[72px] h-auto max-h-16 rounded-[3px] border border-hairline/70 object-contain'
    }

    return (
      <div className="flex h-16 w-[72px] shrink-0 items-center justify-center">
        <img
          src={item.cover_url}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className={imgClass}
        />
      </div>
    )
  }

  return (
    <div className="flex h-16 w-[72px] shrink-0 items-center justify-center">
      <div
        className="flex h-14 w-11 items-center justify-center rounded-[3px] bg-raised text-lg font-medium text-ink-3"
        style={{ borderLeft: `2px solid ${color}` }}
        aria-hidden
      >
        {item.title.trim().charAt(0).toUpperCase()}
      </div>
    </div>
  )
}

export function RecentItems({ items }: { items: RecentItemStat[] }) {
  const { t } = useI18n()
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP)

  useEffect(() => {
    setVisibleCount(PAGE_STEP)
  }, [items])

  if (items.length === 0) return <p className="py-6 text-sm text-ink-3">{t('recent.empty')}</p>

  const shown = items.slice(0, visibleCount)
  const remaining = items.length - shown.length

  return (
    <div>
      <ul className="divide-y divide-hairline">
        {shown.map((item) => {
          const rawProgress = clampPercent(item.progress_percent)
          const progress = rawProgress !== null && rawProgress >= 95 ? 100 : rawProgress
          const isDone = progress !== null && progress >= 92
          const barColor = isDone ? DONE_COLOR : mediaMeta(item.media_type).color
          return (
            <li key={item.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
              <Cover item={item} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-sm text-ink">{item.title}</p>
                  <time dateTime={item.last_consumed_at} className="shrink-0 text-xs text-ink-3">
                    {formatRelative(item.last_consumed_at)}
                  </time>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <SourceBadge source={item.source} />
                  {item.creator && <p className="truncate text-xs text-ink-3">{item.creator}</p>}
                </div>
                <p className="num mt-1.5 text-xs text-ink-3">
                  {formatHoursAsDuration(item.duration_hours_in_range)} {t('recent.inRange')}, {formatHoursAsDuration(item.total_hours_all_time)} {t('recent.total')}
                </p>
                {progress !== null && (
                  <div className="mt-2 flex items-center gap-3">
                    <div
                      className="h-[3px] flex-1 overflow-hidden rounded-full bg-hairline"
                      role="progressbar"
                      aria-label={`${t('recent.progress')} ${item.title}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress)}
                    >
                      <div className="h-full rounded-full" style={{ width: `${progress}%`, backgroundColor: barColor }} />
                    </div>
                    <span className={`num w-9 text-right text-xs ${isDone ? 'text-[#10B981]' : 'text-ink-3'}`}>
                      {formatPercent(progress)}
                    </span>
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {remaining > 0 && (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-hairline pt-4 text-xs">
          <span className="num text-ink-3">
            {formatInt(shown.length)} {t('recent.shownOf')} {formatInt(items.length)} {t('recent.titlesShown')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + PAGE_STEP)}
              className="rounded-sm border border-hairline px-3 py-1.5 text-ink hover:bg-raised"
            >
              +{Math.min(PAGE_STEP, remaining)} {t('recent.more')}
            </button>
            {remaining > PAGE_STEP && (
              <button
                type="button"
                onClick={() => setVisibleCount(items.length)}
                className="rounded-sm border border-hairline px-3 py-1.5 text-ink-2 hover:bg-raised hover:text-ink"
              >
                {t('recent.showAll')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}