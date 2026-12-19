import { COLORS, FONT_MONO, FONT_SANS } from '../../lib/theme'

export const axisLabel = { color: COLORS.ink3, fontFamily: FONT_MONO, fontSize: 11 }

export const tooltipBase = {
  backgroundColor: COLORS.raised,
  borderColor: COLORS.hairline,
  borderWidth: 1,
  padding: [8, 10],
  textStyle: { color: COLORS.ink, fontFamily: FONT_SANS, fontSize: 12 },
  extraCssText: 'box-shadow:none;border-radius:6px;',
}
