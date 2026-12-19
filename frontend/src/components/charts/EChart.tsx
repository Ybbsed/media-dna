import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { EChartsCoreOption } from 'echarts/core'

// Tree-shaking: nur, was die Phase-1-Charts brauchen.
echarts.use([BarChart, GridComponent, TooltipComponent, LegendComponent, AriaComponent, CanvasRenderer])

interface EChartProps {
  option: EChartsCoreOption
  height: number
  ariaLabel: string
}

const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function EChart({ option, height, ariaLabel }: EChartProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ReturnType<typeof echarts.init> | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const chart = echarts.init(host, undefined, { renderer: 'canvas' })
    chartRef.current = chart
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(host)
    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const motion = { animation: !prefersReducedMotion(), animationDuration: 250 }
    const raw = option as Record<string, unknown>
    // Bei responsiven Optionen (baseOption + media) gehören die Animations-Flags in baseOption.
    const merged =
      'baseOption' in raw
        ? { ...raw, baseOption: { ...motion, ...(raw.baseOption as Record<string, unknown>) } }
        : { ...motion, ...raw }
    chartRef.current?.setOption(merged, { notMerge: true })
  }, [option])

  return <div ref={hostRef} role="img" aria-label={ariaLabel} style={{ height }} className="w-full" />
}
