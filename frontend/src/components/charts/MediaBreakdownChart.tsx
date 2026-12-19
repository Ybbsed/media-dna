import { useMemo } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import type { MediaTypeBreakdown } from '../../types/api'
import { COLORS, FONT_MONO, FONT_SANS, mediaMeta } from '../../lib/theme'
import { formatHoursAsDuration, formatPercent } from '../../lib/format'
import { EChart } from './EChart'
import { axisLabel, tooltipBase } from './chartTheme'

export function MediaBreakdownChart({ data }: { data: MediaTypeBreakdown[] }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const sorted = [...data].sort((a, b) => a.hours - b.hours) // größter Balken oben
    return {
      aria: { enabled: true },
      grid: { left: 0, right: 132, top: 4, bottom: 4, containLabel: true },
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: (p: unknown) => {
          const item = p as { dataIndex: number }
          const row = sorted[item.dataIndex]
          if (!row) return ''
          return (
            `<div>${mediaMeta(row.media_type).label}</div>` +
            `<div style="font-family:${FONT_MONO};color:${COLORS.ink2}">${formatHoursAsDuration(row.hours)} · ${row.titles_count} Titel</div>`
          )
        },
      },
      xAxis: { type: 'value', show: false, max: 'dataMax' },
      yAxis: {
        type: 'category',
        data: sorted.map((r) => mediaMeta(r.media_type).label),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { color: COLORS.ink2, fontFamily: FONT_SANS, fontSize: 12 },
      },
      series: [
        {
          type: 'bar',
          barWidth: 14,
          data: sorted.map((r) => ({
            value: r.hours,
            itemStyle: { color: mediaMeta(r.media_type).color, borderRadius: 2 },
          })),
          label: {
            show: true,
            position: 'right',
            distance: 10,
            color: COLORS.ink2,
            fontFamily: FONT_MONO,
            fontSize: 11,
            formatter: (p: { dataIndex: number }) => {
              const row = sorted[p.dataIndex]
              return row ? `${formatHoursAsDuration(row.hours)}  ${formatPercent(row.share_percent)}` : ''
            },
          },
        },
      ],
      textStyle: axisLabel,
    }
  }, [data])

  const height = Math.max(160, data.length * 44 + 8)
  return <EChart option={option} height={height} ariaLabel="Balkendiagramm: Verteilung der Nutzungszeit nach Medienart" />
}
