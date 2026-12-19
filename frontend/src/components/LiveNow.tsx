import type { LiveNowInfo } from '../types/api'
import { formatClock } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { mediaMeta } from '../lib/theme'
import { SourceBadge } from './Badge'

function LiveItem({ info, compact }: { info: LiveNowInfo; compact: boolean }) {
  const color = mediaMeta(info.media_type).color
  const clock =
    info.duration_seconds > 0
      ? `${formatClock(info.position_seconds)} / ${formatClock(info.duration_seconds)}`
      : info.position_seconds > 0
        ? formatClock(info.position_seconds)
        : ''

  return (
    <div className={`flex min-w-0 items-center gap-2 text-xs text-ink-2 ${compact ? 'max-w-[260px]' : ''}`}>
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      <span className="truncate text-ink">{info.title}</span>
      <SourceBadge source={info.source} />
      {clock && <span className="num shrink-0 text-ink-3">{clock}</span>}
    </div>
  )
}

/** Header-Slot: zeigt nur aktiv laufende Quellen (bis zu 2 parallel). */
export function LiveNow({ info }: { info: LiveNowInfo | null | undefined }) {
  const { t } = useI18n()
  const all = info ? [info, ...(info.also_playing ?? [])].filter((x) => x.state === 'playing') : []
  if (all.length === 0) return <span className="text-xs text-ink-3">{t('live.idle')}</span>

  const dual = all.length > 1

  return (
    <div className="flex min-w-0 items-center gap-3">
      {all.slice(0, 2).map((item, idx) => (
        <div key={`${item.source}-${idx}`} className="flex min-w-0 items-center gap-3">
          {idx > 0 && <span className="h-3.5 w-px shrink-0 bg-hairline" aria-hidden />}
          <LiveItem info={item} compact={dual} />
        </div>
      ))}
    </div>
  )
}