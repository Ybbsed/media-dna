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
}

function pctDelta(val: number | null | undefined): DeltaInfo | null {
  if (val == null || !Number.isFinite(val)) return null
  const rounded = Math.round(val)
  if (rounded > 0) return { text: `+${rounded}%`, tone: 'up' }
  if (rounded < 0) return { text: `${rounded}%`, tone: 'down' }
  return { text: '0%', tone: 'flat' }
}

function intDelta(val: number | null | undefined): DeltaInfo | null {
  if (val == null || !Number.isFinite(val)) return null
  if (val > 0) return { text: `+${formatInt(val)}`, tone: 'up' }
  if (val < 0) return { text: formatInt(val), tone: 'down' }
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
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-hairline bg-hairline lg:grid-cols-5">
      {items.map((k, i) => {
        const toneClass =
          k.delta?.tone === 'up'
            ? 'text-[#10B981]'
            : k.delta?.tone === 'down'
              ? 'text-[#f87171]'
              : 'text-ink-3'

        return (
          <div
            key={k.label}
            className={`bg-surface px-5 py-4 ${i === items.length - 1 ? 'col-span-2 lg:col-span-1' : ''}`}
          >
            <dt className="text-xs text-ink-3">{k.label}</dt>
            <dd className="num mt-1.5 flex items-baseline gap-2 text-xl font-medium whitespace-nowrap text-ink sm:text-2xl">
              {k.value}
              {k.hint && <span className="text-xs font-normal text-ink-3">{k.hint}</span>}
            </dd>
            {k.delta && (
              <p className="num mt-1 flex items-center gap-1.5 text-[11px]">
                <span className={`font-medium ${toneClass}`}>{k.delta.text}</span>
                <span className="text-ink-3">{t('kpi.vsPrev')}</span>
              </p>
            )}
          </div>
        )
      })}
    </dl>
  )
}