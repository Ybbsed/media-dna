import type { TagStat } from '../types/api'
import { formatWeight } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { SourceBadge } from './Badge'

export function TopTags({ tags }: { tags: TagStat[] }) {
  const { t } = useI18n()
  if (tags.length === 0) return <p className="py-6 text-sm text-ink-3">{t('topTags.empty')}</p>
  const max = Math.max(...tags.map((item) => item.weight), Number.EPSILON)

  return (
    <ul className="divide-y divide-hairline/70">
      {tags.map((item) => (
        <li key={item.tag} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-sm font-medium text-ink">{item.tag}</span>
            <span className="num text-xs text-ink-2">{formatWeight(item.weight, max)}</span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-hairline/80" aria-hidden>
            <div
              className="h-full rounded-full"
              style={{
                width: `${(item.weight / max) * 100}%`,
                background: 'linear-gradient(90deg, var(--color-accent), color-mix(in srgb, var(--color-accent) 45%, var(--color-ink-2)))',
              }}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {item.sources.map((s) => (
              <SourceBadge key={s} source={s} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  )
}