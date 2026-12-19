import { sourceMeta } from '../lib/theme'

/** Quellen-Badge: Punkt in der Farbe der zugehörigen Medienart + Name. */
export function SourceBadge({ source }: { source: string }) {
  const { label, color } = sourceMeta(source)
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm border border-hairline px-1.5 py-0.5 text-[11px] leading-none text-ink-2">
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {label}
    </span>
  )
}
