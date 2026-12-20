import { useMemo } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import type { MediaTypeBreakdown } from '../../types/api'
import { FONT_MONO, FONT_SANS, mediaMeta } from '../../lib/theme'
import { formatHoursAsDuration, formatPercent } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { useSkin } from '../../lib/skins'
import { EChart } from './EChart'
import { makeAxisLabel, makeTooltipBase } from './chartTheme'

export function MediaBreakdownChart({ data }: { data: MediaTypeBreakdown[] }) {
  const { skin } = useSkin()
  const { t, mediaLabel } = useI18n()

  const option = useMemo<EChartsCoreOption>(() => {
    const tk = skin.tokens
    const axis = makeAxisLabel(skin)
    const tip = makeTooltipBase(skin)
    const sorted = [...data].sort((a, b) => a.hours - b.hours)
    const barRadius = (skin.id === 'telemetry' || skin.id === 'eink' || skin.id === 'amber') ? 1 : 99

    return {
      aria: { enabled: true },
      grid: { left: 0, right: 132, top: 4, bottom: 4, containLabel: true },
      tooltip: {
        ...tip,
        trigger: 'item',
        formatter: (p: unknown) => {
          const item = p as { dataIndex: number }
          const row = sorted[item.dataIndex]
          if (!row) return ''
          return (
            `<div style="font-weight:600;margin-bottom:2px">${mediaLabel(row.media_type)}</div>` +
            `<div style="font-family:${FONT_MONO};color:${tk.ink2}">${formatHoursAsDuration(row.hours)} · ${row.titles_count} ${t('chart.titles')}</div>`
          )
        },
      },
      xAxis: { type: 'value', show: false, max: 'dataMax' },
      yAxis: {
        type: 'category',
        data: sorted.map((r) => mediaLabel(r.media_type)),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { color: tk.ink2, fontFamily: FONT_SANS, fontSize: 12 },
      },
      series: [
        {
          type: 'bar',
          barWidth: 12,
          showBackground: true,
          backgroundStyle: { color: tk.chartGrid, borderRadius: barRadius },
          data: sorted.map((r) => ({
            value: r.hours,
            itemStyle: { color: mediaMeta(r.media_type).color, borderRadius: barRadius },
          })),
          label: {
            show: true,
            position: 'right',
            distance: 10,
            color: tk.ink2,
            fontFamily: FONT_MONO,
            fontSize: 11,
            formatter: (p: { dataIndex: number }) => {
              const row = sorted[p.dataIndex]
              return row ? `${formatHoursAsDuration(row.hours)}  ${formatPercent(row.share_percent)}` : ''
            },
          },
        },
      ],
      textStyle: axis,
    }
  }, [data, skin, t, mediaLabel])

  const height = Math.max(160, data.length * 44 + 8)
  return <EChart option={option} height={height} ariaLabel={t('overview.byMediaType')} />
}