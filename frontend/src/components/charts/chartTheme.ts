import { COLORS, FONT_MONO, FONT_SANS } from '../../lib/theme'
import type { SkinDefinition } from '../../lib/skins'

export const axisLabel = { color: COLORS.ink3, fontFamily: FONT_MONO, fontSize: 11 }

export const tooltipBase = {
  backgroundColor: COLORS.raised,
  borderColor: COLORS.hairline,
  borderWidth: 1,
  padding: [8, 10],
  textStyle: { color: COLORS.ink, fontFamily: FONT_SANS, fontSize: 12 },
  extraCssText: 'box-shadow:0 12px 28px -12px rgba(0,0,0,0.55);border-radius:8px;',
}

export function makeAxisLabel(skin: SkinDefinition) {
  return { color: skin.tokens.ink3, fontFamily: FONT_MONO, fontSize: 11 }
}

export function makeTooltipBase(skin: SkinDefinition) {
  const shadow =
    skin.mode === 'light'
      ? '0 10px 24px -10px rgba(24,23,21,0.18)'
      : '0 14px 32px -12px rgba(0,0,0,0.68)'
  return {
    backgroundColor: skin.tokens.raised,
    borderColor: skin.tokens.hairline,
    borderWidth: 1,
    padding: [9, 12],
    textStyle: { color: skin.tokens.ink, fontFamily: FONT_SANS, fontSize: 12 },
    extraCssText: `box-shadow:${shadow};border-radius:8px;`,
  }
}