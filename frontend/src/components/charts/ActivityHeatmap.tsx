import { useMemo, useState } from 'react'
import type { HeatmapCell, MediaType } from '../../types/api'
import { formatHoursAsDuration, formatInt } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { useSkin } from '../../lib/skins'
import { mediaMeta } from '../../lib/theme'

type HeatmapMode = 'media' | 'intensity'

const DAYS_SHORT = {
  de: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
} as const

const DAYS_FULL = {
  de: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
} as const

const HOURS = Array.from({ length: 24 }, (_, i) => i)

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`
}

export function ActivityHeatmap({ cells }: { cells: HeatmapCell[] }) {
  const { lang, t, mediaLabel } = useI18n()
  const { skin } = useSkin()
  const [mode, setMode] = useState<HeatmapMode>('media')
  const [hovered, setHovered] = useState<{ weekday: number; hour: number } | null>(null)

  const { cellMap, maxWeight, activeTypes } = useMemo(() => {
    const map = new Map<string, HeatmapCell>()
    let maxW = 0
    const types = new Set<MediaType>()
    for (const c of cells) {
      map.set(`${c.weekday}-${c.hour}`, c)
      const w = c.hours > 0 ? c.hours : c.events * 0.05
      if (w > maxW) maxW = w
      if (c.top_media_type) types.add(c.top_media_type)
    }
    return { cellMap: map, maxWeight: maxW || 1, activeTypes: Array.from(types) }
  }, [cells])

  if (cells.length === 0) {
    return <p className="py-6 text-xs text-ink-3">{t('heatmap.empty')}</p>
  }

  const hoveredCell = hovered ? cellMap.get(`${hovered.weekday}-${hovered.hour}`) : null
  const cellRadius = (skin.id === 'telemetry' || skin.id === 'eink' || skin.id === 'amber') ? 'rounded-[1px]' : 'rounded-[4px]'

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-h-[18px] text-ink-2">
          {hovered ? (
            hoveredCell ? (
              <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-medium text-ink">
                  {DAYS_FULL[lang][hovered.weekday]} {String(hovered.hour).padStart(2, '0')}:00–
                  {String((hovered.hour + 1) % 24).padStart(2, '0')}:00
                </span>
                <span className="num text-ink">
                  {hoveredCell.hours > 0 ? formatHoursAsDuration(hoveredCell.hours) : '< 1 min'}
                </span>
                <span className="num text-ink-3">
                  ({formatInt(hoveredCell.events)} {t('heatmap.events')})
                </span>
                {hoveredCell.top_media_type && (
                  <span className="inline-flex items-center gap-1 text-ink-2">
                    <span>· {t('heatmap.topMedium')}:</span>
                    <span
                      className="size-1.5 rounded-full"
                      style={{ backgroundColor: mediaMeta(hoveredCell.top_media_type).color }}
                    />
                    <span>{mediaLabel(hoveredCell.top_media_type)}</span>
                  </span>
                )}
              </span>
            ) : (
              <span className="text-ink-3">
                {DAYS_FULL[lang][hovered.weekday]} {String(hovered.hour).padStart(2, '0')}:00–
                {String((hovered.hour + 1) % 24).padStart(2, '0')}:00 · {t('heatmap.noActivity')}
              </span>
            )
          ) : (
            <span className="text-ink-3">{t('heatmap.hoverHint')}</span>
          )}
        </div>

        <div className="flex rounded-sm border border-hairline bg-canvas/60 p-0.5">
          <button
            type="button"
            onClick={() => setMode('media')}
            className={`rounded-[4px] px-2 py-0.5 text-[11px] transition-colors ${
              mode === 'media' ? 'bg-raised font-medium text-ink' : 'text-ink-3 hover:text-ink'
            }`}
          >
            {t('heatmap.modeMedia')}
          </button>
          <button
            type="button"
            onClick={() => setMode('intensity')}
            className={`rounded-[4px] px-2 py-0.5 text-[11px] transition-colors ${
              mode === 'intensity' ? 'bg-raised font-medium text-ink' : 'text-ink-3 hover:text-ink'
            }`}
          >
            {t('heatmap.modeIntensity')}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[560px] space-y-1">
          <div className="grid grid-cols-[34px_repeat(24,minmax(0,1fr))] gap-1 text-[10px] text-ink-3">
            <span />
            {HOURS.map((hr) => (
              <span key={hr} className="num text-center">
                {hr % 3 === 0 ? String(hr).padStart(2, '0') : ''}
              </span>
            ))}
          </div>

          {DAYS_SHORT[lang].map((dayLabel, wd) => (
            <div key={dayLabel} className="grid grid-cols-[34px_repeat(24,minmax(0,1fr))] items-center gap-1">
              <span className="text-[11px] text-ink-3">{dayLabel}</span>
              {HOURS.map((hr) => {
                const c = cellMap.get(`${wd}-${hr}`)
                const weight = c ? (c.hours > 0 ? c.hours : c.events * 0.05) : 0
                const norm = weight > 0 ? Math.min(1, Math.pow(weight / maxWeight, 0.6)) : 0
                const alpha = norm > 0 ? 0.24 + norm * 0.76 : 0
                const baseHex =
                  mode === 'media' && c?.top_media_type
                    ? mediaMeta(c.top_media_type).color
                    : skin.tokens.accent
                const bg = c ? hexToRgba(baseHex, alpha) : skin.tokens.emptyCell
                const isHover = hovered?.weekday === wd && hovered?.hour === hr

                return (
                  <button
                    key={hr}
                    type="button"
                    onMouseEnter={() => setHovered({ weekday: wd, hour: hr })}
                    onFocus={() => setHovered({ weekday: wd, hour: hr })}
                    onMouseLeave={() => setHovered(null)}
                    aria-label={`${DAYS_FULL[lang][wd]} ${String(hr).padStart(2, '0')}:00`}
                    className={`h-5 w-full ${cellRadius} border transition-transform ${
                      isHover ? 'scale-110 border-ink/70' : 'border-hairline/40'
                    }`}
                    style={{ backgroundColor: bg }}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-2.5 text-[11px] text-ink-3">
        {mode === 'media' ? (
          <div className="flex flex-wrap items-center gap-3">
            {activeTypes.map((mt) => (
              <span key={mt} className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ backgroundColor: mediaMeta(mt).color }} />
                <span>{mediaLabel(mt)}</span>
              </span>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span>{t('heatmap.less')}</span>
            {[0.2, 0.4, 0.6, 0.8, 1].map((a) => (
              <span
                key={a}
                className={`size-3 ${cellRadius} border border-hairline/40`}
                style={{ backgroundColor: hexToRgba(skin.tokens.accent, a) }}
              />
            ))}
            <span>{t('heatmap.more')}</span>
          </div>
        )}
      </div>
    </div>
  )
}