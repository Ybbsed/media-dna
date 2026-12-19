import { getLang, type Lang } from './i18n'

const LOCALES: Record<Lang, string> = {
  de: 'de-AT',
  en: 'en-US',
}

const nfMap: Record<Lang, Intl.NumberFormat> = {
  de: new Intl.NumberFormat(LOCALES.de),
  en: new Intl.NumberFormat(LOCALES.en),
}

const nf1Map: Record<Lang, Intl.NumberFormat> = {
  de: new Intl.NumberFormat(LOCALES.de, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  en: new Intl.NumberFormat(LOCALES.en, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
}

const rtfMap: Record<Lang, Intl.RelativeTimeFormat> = {
  de: new Intl.RelativeTimeFormat(LOCALES.de, { numeric: 'auto' }),
  en: new Intl.RelativeTimeFormat(LOCALES.en, { numeric: 'auto' }),
}

export const formatInt = (n: number): string => nfMap[getLang()].format(Math.round(n))

/** Stunden (Backend-Einheit) -> "12,4 h" / "12.4 h" */
export const formatHours = (hours: number): string => `${nf1Map[getLang()].format(hours)} h`

/** Sekunden -> "12 h 30 min" bzw. "45 min" */
export function formatDuration(seconds: number): string {
  const totalMin = Math.round(seconds / 60)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** Stunden -> "12 h 30 min" */
export const formatHoursAsDuration = (hours: number): string => formatDuration(hours * 3600)

/** Prozentwert 0..100 -> "62 %" / "62%" */
export const formatPercent = (percent: number): string =>
  getLang() === 'de' ? `${Math.round(percent)} %` : `${Math.round(percent)}%`

/** Backend liefert 0..100 oder null; hier nur auf den gueltigen Bereich begrenzen. */
export function clampPercent(p: number | null): number | null {
  if (p === null || Number.isNaN(p)) return null
  return Math.min(100, Math.max(0, p))
}

/** Sekunden -> "3:05" bzw. "1:02:09" */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** Tag-Gewichte: lesbar runden. */
export function formatWeight(weight: number, max: number): string {
  const digits = max >= 10 ? 1 : 2
  return weight.toLocaleString(LOCALES[getLang()], { minimumFractionDigits: 0, maximumFractionDigits: digits })
}

/** "2026-12-19" -> "19.12." (DE) / "12/19" (EN) */
export function formatDayShort(isoDate: string): string {
  const [, m, d] = isoDate.slice(0, 10).split('-')
  return getLang() === 'de' ? `${d}.${m}.` : `${m}/${d}`
}

export function formatRelative(iso: string | null, now: number = Date.now()): string {
  const lang = getLang()
  if (!iso) return lang === 'de' ? 'noch nie' : 'never'
  const diffSec = Math.round((new Date(iso).getTime() - now) / 1000)
  const abs = Math.abs(diffSec)
  if (abs < 45) return lang === 'de' ? 'gerade eben' : 'just now'
  const rtf = rtfMap[lang]
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour')
  return rtf.format(Math.round(diffSec / 86400), 'day')
}