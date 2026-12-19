import type { TagStat } from '../types/api'
import { formatWeight } from '../lib/format'
import { SourceBadge } from './Badge'

export function TopTags({ tags }: { tags: TagStat[] }) {
  if (tags.length === 0) return <p className="py-6 text-sm text-ink-3">Noch keine Tags im Zeitraum.</p>
  const max = Math.max(...tags.map((t) => t.weight), Number.EPSILON)

  return (
    <ul className="divide-y divide-hairline">
      {tags.map((t) => (
        <li key={t.tag} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-sm text-ink">{t.tag}</span>
            <span className="num text-xs text-ink-2">{formatWeight(t.weight, max)}</span>
          </div>
          <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-hairline" aria-hidden>
            <div className="h-full rounded-full bg-ink-3" style={{ width: `${(t.weight / max) * 100}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {t.sources.map((s) => (
              <SourceBadge key={s} source={s} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  )
}
