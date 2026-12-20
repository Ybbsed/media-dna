import { useMemo } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import type { DailyActivityPoint } from '../../types/api'
import { FONT_MONO, FONT_SANS, MEDIA_ORDER, mediaMeta } from '../../lib/theme'
import { formatDayShort, formatHoursAsDuration } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { useSkin } from '../../lib/skins'
import { EChart } from './EChart'
import { makeAxisLabel, makeTooltipBase } from './chartTheme'

function collectTypes(data: DailyActivityPoint[]): string[] {
  const seen = new Set<string>()
  for (const d of data) for (const k of Object.keys(d.breakdown)) seen.add(k)
  const known = MEDIA_ORDER.filter((t) => seen.has(t))
  const extra = [...seen].filter((t) => !(MEDIA_ORDER as readonly string[]).includes(t))
  return [...known, ...extra]
}

export function DailyActivityChart({ data }: { data: DailyActivityPoint[] }) {
  const { skin } = useSkin()
  const { t, mediaLabel } = useI18n()

  const option = useMemo<EChartsCoreOption>(() => {
    const tk = skin.tokens
    const axis = makeAxisLabel(skin)
    const tip = makeTooltipBase(skin)
    const types = collectTypes(data)
    const dates = data.map((d) => d.date)
    const radiusTop = (skin.id === 'telemetry' || skin.id === 'eink' || skin.id === 'amber') ? 1 : 4

    const base = {
      aria: { enabled: true },
      grid: { left: 36, right: 6, top: 38, bottom: 24 },
      legend: {
        top: 0,
        left: 0,
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { color: tk.ink2, fontFamily: FONT_SANS, fontSize: 12 },
      },
      tooltip: {
        ...tip,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: tk.pointerFill } },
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
                `<span><span style="display:inline-block;width:8px;height:8px;border-radius:99px;background:${r.color};margin-right:7px"></span>${r.seriesName}</span>` +
                `<span style="font-family:${FONT_MONO}">${formatHoursAsDuration(r.value)}</span></div>`,
            )
            .join('')
          return (
            `<div style="margin-bottom:5px;color:${tk.ink2};font-family:${FONT_MONO};font-size:11px">${first.axisValue}</div>` +
            (lines || `<div style="color:${tk.ink3}">${t('chart.noActivity')}</div>`) +
            (active.length > 1
              ? `<div style="display:flex;justify-content:space-between;gap:20px;margin-top:6px;padding-top:6px;border-top:1px solid ${tk.hairline};font-weight:600"><span>${t('chart.total')}</span><span style="font-family:${FONT_MONO}">${formatHoursAsDuration(total)}</span></div>`
              : '')
          )
        },
      },
      xAxis: {
        type: 'category',
        data: dates.map(formatDayShort),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: tk.hairline } },
        axisLabel: { ...axis, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        axisLabel: { ...axis, formatter: '{value} h' },
        splitLine: { lineStyle: { color: tk.chartGrid, type: 'dashed' } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: types.map((mType, i) => ({
        name: mediaLabel(mType),
        type: 'bar',
        stack: 'total',
        barMaxWidth: 22,
        itemStyle: {
          color: mediaMeta(mType).color,
          borderRadius: i === types.length - 1 ? [radiusTop, radiusTop, 0, 0] : 0,
        },
        emphasis: { focus: 'series' },
        data: data.map((d) => +(d.breakdown[mType] ?? 0).toFixed(3)),
      })),
    }

    return { baseOption: base, media: [{ query: { maxWidth: 520 }, option: { grid: { top: 64 } } }] }
  }, [data, skin, t, mediaLabel])

  return <EChart option={option} height={300} ariaLabel={t('overview.dailyActivity')} />
}