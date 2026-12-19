import type { OverviewKpis } from '../types/api'
import { formatHours, formatInt } from '../lib/format'
import { useI18n } from '../lib/i18n'

interface Kpi {
  label: string
  value: string
  hint?: string
}

export function KpiStrip({ kpis, rangeDays }: { kpis: OverviewKpis; rangeDays: number }) {
  const { t } = useI18n()

  const items: Kpi[] = [
    { label: t('kpi.totalTime'), value: formatHours(kpis.total_hours) },
    { label: t('kpi.activeDays'), value: formatInt(kpis.active_days), hint: rangeDays > 0 ? `${t('kpi.of')} ${rangeDays}` : undefined },
    { label: t('kpi.currentStreak'), value: formatInt(kpis.current_streak_days), hint: kpis.current_streak_days === 1 ? t('kpi.day') : t('kpi.days') },
    { label: t('kpi.titles'), value: formatInt(kpis.unique_titles) },
    { label: t('kpi.events'), value: formatInt(kpis.total_events) },
  ]

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-hairline bg-hairline lg:grid-cols-5">
      {items.map((k, i) => (
        <div
          key={k.label}
          className={`bg-surface px-5 py-4 ${i === items.length - 1 ? 'col-span-2 lg:col-span-1' : ''}`}
        >
          <dt className="text-xs text-ink-3">{k.label}</dt>
          <dd className="num mt-1.5 flex items-baseline gap-2 text-xl font-medium whitespace-nowrap text-ink sm:text-2xl">
            {k.value}
            {k.hint && <span className="text-xs font-normal text-ink-3">{k.hint}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}