import { sourceMeta } from '../lib/theme'

/** Quellen-Badge: sanft eingefärbte Pill in der Markenfarbe der Medienart. */
export function SourceBadge({ source }: { source: string }) {
  const { label, color } = sourceMeta(source)
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none text-ink-2"
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 11%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 28%, var(--color-hairline))`,
      }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {label}
    </span>
  )
}