import type { OverviewKpis } from '../types/api'
import { formatHours, formatInt } from '../lib/format'
import { useI18n } from '../lib/i18n'

interface DeltaInfo {
  text: string
  tone: 'up' | 'down' | 'flat'
}

interface Kpi {
  label: string
  value: string
  hint?: string
  delta?: DeltaInfo | null
  primary?: boolean
}

function pctDelta(val: number | null | undefined): DeltaInfo | null {
  if (val == null || !Number.isFinite(val)) return null
  const rounded = Math.round(val)
  if (rounded > 0) return { text: `↑ +${rounded}%`, tone: 'up' }
  if (rounded < 0) return { text: `↓ ${rounded}%`, tone: 'down' }
  return { text: '0%', tone: 'flat' }
}

function intDelta(val: number | null | undefined): DeltaInfo | null {
  if (val == null || !Number.isFinite(val)) return null
  if (val > 0) return { text: `↑ +${formatInt(val)}`, tone: 'up' }
  if (val < 0) return { text: `↓ ${formatInt(val)}`, tone: 'down' }
  return { text: '0', tone: 'flat' }
}

export function KpiStrip({ kpis, rangeDays }: { kpis: OverviewKpis; rangeDays: number }) {
  const { t } = useI18n()
  const showDelta = rangeDays > 0

  const items: Kpi[] = [
    {
      label: t('kpi.totalTime'),
      value: formatHours(kpis.total_hours),
      delta: showDelta ? pctDelta(kpis.total_hours_delta_pct) : null,
      primary: true,
    },
    {
      label: t('kpi.activeDays'),
      value: formatInt(kpis.active_days),
      hint: rangeDays > 0 ? `${t('kpi.of')} ${rangeDays}` : undefined,
      delta: showDelta ? intDelta(kpis.active_days_delta) : null,
    },
    {
      label: t('kpi.currentStreak'),
      value: formatInt(kpis.current_streak_days),
      hint: kpis.current_streak_days === 1 ? t('kpi.day') : t('kpi.days'),
    },
    {
      label: t('kpi.titles'),
      value: formatInt(kpis.unique_titles),
      delta: showDelta ? pctDelta(kpis.unique_titles_delta_pct) : null,
    },
    {
      label: t('kpi.events'),
      value: formatInt(kpis.total_events),
      delta: showDelta ? pctDelta(kpis.total_events_delta_pct) : null,
    },
  ]

  return (
    <dl className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
      {items.map((k, i) => {
        const badgeStyle =
          k.delta?.tone === 'up'
            ? 'border-[#10B981]/30 bg-[#10B981]/12 text-[#10B981]'
            : k.delta?.tone === 'down'
              ? 'border-[#ef4444]/30 bg-[#ef4444]/12 text-[#ef4444]'
              : 'border-hairline bg-raised text-ink-3'

        return (
          <div
            key={k.label}
            className={`dna-kpi ${k.primary ? 'dna-kpi-primary' : ''} ${
              i === items.length - 1 ? 'col-span-2 lg:col-span-1' : ''
            }`}
          >
            <dt className="text-[11px] font-medium uppercase tracking-[0.11em] text-ink-3">{k.label}</dt>
            <dd className="num mt-2 flex items-baseline gap-2 text-2xl font-semibold tracking-tight whitespace-nowrap text-ink sm:text-[26px]">
              {k.value}
              {k.hint && <span className="text-xs font-normal text-ink-3">{k.hint}</span>}
            </dd>
            {k.delta && (
              <p className="num mt-2 flex items-center gap-1.5 text-[11px]">
                <span className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none ${badgeStyle}`}>
                  {k.delta.text}
                </span>
                <span className="truncate text-ink-3">{t('kpi.vsPrev')}</span>
              </p>
            )}
          </div>
        )
      })}
    </dl>
  )
}