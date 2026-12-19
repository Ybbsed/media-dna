import { useMemo } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import type { DailyActivityPoint } from '../../types/api'
import { COLORS, FONT_MONO, FONT_SANS, MEDIA_ORDER, mediaMeta } from '../../lib/theme'
import { formatDayShort, formatHoursAsDuration } from '../../lib/format'
import { EChart } from './EChart'
import { axisLabel, tooltipBase } from './chartTheme'

/** Bekannte Medienarten in fester Reihenfolge, unbekannte aus dem Backend hinten angehängt. */
function collectTypes(data: DailyActivityPoint[]): string[] {
  const seen = new Set<string>()
  for (const d of data) for (const k of Object.keys(d.breakdown)) seen.add(k)
  const known = MEDIA_ORDER.filter((t) => seen.has(t))
  const extra = [...seen].filter((t) => !(MEDIA_ORDER as readonly string[]).includes(t))
  return [...known, ...extra]
}

export function DailyActivityChart({ data }: { data: DailyActivityPoint[] }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const types = collectTypes(data)
    const dates = data.map((d) => d.date)
    const base = {
      aria: { enabled: true },
      grid: { left: 36, right: 4, top: 36, bottom: 24 },
      legend: {
        top: 0,
        left: 0,
        icon: 'roundRect',
        itemWidth: 10,
        itemHeight: 10,
        itemGap: 16,
        textStyle: { color: COLORS.ink2, fontFamily: FONT_SANS, fontSize: 12 },
      },
      tooltip: {
        ...tooltipBase,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255,255,255,0.04)' } },
        formatter: (params: unknown) => {
          const rows = params as Array<{ axisValue: string; seriesName: string; value: number; color: string }>
          const first = rows[0]
          if (!first) return ''
          const active = rows.filter((r) => r.value > 0)
          const total = active.reduce((a, r) => a + r.value, 0)
          const lines = active
            .map(
              (r) =>
                `<div style="display:flex;justify-content:space-between;gap:20px;line-height:1.7">` +
                `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${r.color};margin-right:6px"></span>${r.seriesName}</span>` +
                `<span style="font-family:${FONT_MONO}">${formatHoursAsDuration(r.value)}</span></div>`,
            )
            .join('')
          return (
            `<div style="margin-bottom:4px;color:${COLORS.ink2};font-family:${FONT_MONO}">${first.axisValue}</div>` +
            (lines || `<div style="color:${COLORS.ink3}">Keine Aktivität</div>`) +
            (active.length > 1
              ? `<div style="display:flex;justify-content:space-between;gap:20px;margin-top:4px;padding-top:4px;border-top:1px solid ${COLORS.hairline}"><span>Gesamt</span><span style="font-family:${FONT_MONO}">${formatHoursAsDuration(total)}</span></div>`
              : '')
          )
        },
      },
      xAxis: {
        type: 'category',
        data: dates.map(formatDayShort),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: COLORS.hairline } },
        axisLabel: { ...axisLabel, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        axisLabel: { ...axisLabel, formatter: '{value} h' },
        splitLine: { lineStyle: { color: COLORS.hairline } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: types.map((t, i) => ({
        name: mediaMeta(t).label,
        type: 'bar',
        stack: 'total',
        barMaxWidth: 20,
        itemStyle: { color: mediaMeta(t).color, borderRadius: i === types.length - 1 ? [2, 2, 0, 0] : 0 },
        emphasis: { focus: 'series' },
        data: data.map((d) => +(d.breakdown[t] ?? 0).toFixed(3)),
      })),
    }
    // Schmale Container: Legende bricht um -> mehr Platz über dem Plot.
    return { baseOption: base, media: [{ query: { maxWidth: 520 }, option: { grid: { top: 64 } } }] }
  }, [data])

  return <EChart option={option} height={300} ariaLabel="Gestapeltes Balkendiagramm: Tägliche Aktivität nach Medienart in Stunden" />
}
