import type { LiveNowInfo } from '../types/api'
import { formatClock } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { mediaMeta } from '../lib/theme'

function Equalizer({ color }: { color: string }) {
  return (
    <span className="inline-flex h-3 items-end gap-[2px] shrink-0" aria-hidden>
      <span className="eq-bar" style={{ backgroundColor: color }} />
      <span className="eq-bar eq-bar-2" style={{ backgroundColor: color }} />
      <span className="eq-bar eq-bar-3" style={{ backgroundColor: color }} />
    </span>
  )
}

function LivePill({ info, compact }: { info: LiveNowInfo; compact: boolean }) {
  const { mediaLabel } = useI18n()
  const color = mediaMeta(info.media_type).color
  const clock =
    info.duration_seconds > 0
      ? `${formatClock(info.position_seconds)} / ${formatClock(info.duration_seconds)}`
      : info.position_seconds > 0
        ? formatClock(info.position_seconds)
        : ''

  return (
    <div
      className={`flex min-w-0 items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors ${
        compact ? 'max-w-[250px]' : 'max-w-[420px]'
      }`}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 11%, var(--color-surface))`,
        borderColor: `color-mix(in srgb, ${color} 36%, var(--color-hairline))`,
      }}
    >
      <Equalizer color={color} />
      <span className="truncate font-medium text-ink" title={info.title}>
        {info.title}
      </span>
      <span
        className="hidden shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none sm:inline"
        style={{
          color,
          backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`,
        }}
      >
        {mediaLabel(info.media_type)}
      </span>
      {clock && <span className="num shrink-0 text-[11px] text-ink-2">{clock}</span>}
    </div>
  )
}

/** Header-Slot: zeigt aktiv laufende Quellen als lebendige Status-Pills (bis zu 2 parallel). */
export function LiveNow({ info }: { info: LiveNowInfo | null | undefined }) {
  const { t } = useI18n()
  const all = info ? [info, ...(info.also_playing ?? [])].filter((x) => x.state === 'playing') : []

  if (all.length === 0) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-hairline/70 bg-surface/60 px-2.5 py-1 text-[11px] text-ink-3">
        <span className="size-1.5 rounded-full bg-ink-3/60" aria-hidden />
        {t('live.idle')}
      </span>
    )
  }

  const dual = all.length > 1

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {all.slice(0, 2).map((item, idx) => (
        <LivePill key={`${item.source}-${idx}`} info={item} compact={dual} />
      ))}
    </div>
  )
}