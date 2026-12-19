import type { LiveNowInfo } from '../types/api'
import { formatClock } from '../lib/format'
import { mediaMeta } from '../lib/theme'
import { SourceBadge } from './Badge'

/** Header-Slot: was läuft gerade (aus `OverviewResponse.live_now`). */
export function LiveNow({ info }: { info: LiveNowInfo | null | undefined }) {
  if (!info) return <span className="text-ink-3">Gerade nichts aktiv</span>

  const color = mediaMeta(info.media_type).color
  const playing = info.state === 'playing'
  const clock =
    info.duration_seconds > 0
      ? `${formatClock(info.position_seconds)} / ${formatClock(info.duration_seconds)}`
      : formatClock(info.position_seconds)

  return (
    <div className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
      <span
        className="size-2 shrink-0 rounded-full"
        style={playing ? { backgroundColor: color } : { border: `1.5px solid ${color}` }}
        aria-hidden
      />
      <span className="sr-only">{playing ? 'Läuft gerade:' : 'Pausiert:'}</span>
      <span className="truncate text-ink">{info.title}</span>
      <SourceBadge source={info.source} />
      <span className="num shrink-0 text-ink-3">{clock}</span>
      {!playing && <span className="shrink-0 text-ink-3">pausiert</span>}
    </div>
  )
}
