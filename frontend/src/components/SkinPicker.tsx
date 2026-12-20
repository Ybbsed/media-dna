import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { SKINS, useSkin } from '../lib/skins'

export function SkinPicker({ align = 'right' }: { align?: 'left' | 'right' }) {
  const { lang, t } = useI18n()
  const { skin, skinId, setSkin, density, setDensity, ambient, setAmbient } = useSkin()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pickRandomSkin = () => {
    const others = SKINS.filter((s) => s.id !== skinId)
    const next = others[Math.floor(Math.random() * others.length)]
    if (next) setSkin(next.id)
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={t('skin.title')}
        className="inline-flex items-center gap-2 rounded-sm border border-hairline bg-surface/80 px-2.5 py-1.5 text-xs text-ink-2 transition-colors hover:border-ink-3/60 hover:bg-raised hover:text-ink"
      >
        <span className="text-sm leading-none" aria-hidden>{skin.icon}</span>
        <span className="hidden sm:inline">{t('skin.button')}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('skin.title')}
          className={`pop-in absolute top-11 z-50 w-[460px] max-w-[calc(100vw-2rem)] rounded-md border border-hairline bg-surface p-4 shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold tracking-tight text-ink">{t('skin.title')}</p>
              <p className="text-[11px] text-ink-3">{t('skin.subtitle')}</p>
            </div>
            <button
              type="button"
              onClick={pickRandomSkin}
              className="inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-canvas/80 px-2.5 py-1 text-[11px] font-medium text-ink-2 transition-colors hover:border-accent/60 hover:bg-raised hover:text-ink"
            >
              <span aria-hidden>🎲</span>
              <span>{t('skin.random')}</span>
            </button>
          </div>

          <div className="grid max-h-[360px] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
            {SKINS.map((item) => {
              const selected = item.id === skinId
              const badgeLabel =
                item.badge === 'light'
                  ? t('skin.lightTag')
                  : item.badge === 'whimsy'
                    ? t('skin.whimsyTag')
                    : item.badge === 'retro'
                      ? t('skin.retroTag')
                      : item.badge === 'cozy'
                        ? t('skin.cozyTag')
                        : item.badge === 'clean'
                          ? t('skin.cleanTag')
                          : null

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSkin(item.id)}
                  className={`flex flex-col justify-between gap-2 rounded-sm border px-3 py-2.5 text-left transition-all ${
                    selected
                      ? 'border-accent bg-raised text-ink'
                      : 'border-hairline/70 bg-canvas/55 text-ink-2 hover:border-ink-3/50 hover:bg-raised/65 hover:text-ink'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="text-sm leading-none" aria-hidden>{item.icon}</span>
                      <span className="truncate text-xs font-medium text-ink">{item.name}</span>
                    </span>
                    {badgeLabel && (
                      <span className="shrink-0 rounded-[3px] border border-hairline bg-surface px-1 py-0.2 text-[9px] uppercase tracking-wider text-ink-3">
                        {badgeLabel}
                      </span>
                    )}
                  </div>

                  <p className="truncate text-[11px] text-ink-3">{item.tagline[lang]}</p>

                  <span className="flex items-center gap-1" aria-hidden>
                    {item.swatches.map((hex, idx) => (
                      <span
                        key={`${item.id}-${idx}`}
                        className="h-2 flex-1 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="mt-3.5 space-y-2.5 border-t border-hairline pt-3">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-ink-2">{t('skin.density')}</span>
              <div className="flex rounded-sm border border-hairline bg-canvas p-0.5">
                {(['comfortable', 'compact'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDensity(d)}
                    className={`rounded-[4px] px-2 py-0.5 text-[11px] transition-colors ${
                      density === d ? 'bg-raised font-medium text-ink' : 'text-ink-3 hover:text-ink'
                    }`}
                  >
                    {t(d === 'comfortable' ? 'skin.density.comfortable' : 'skin.density.compact')}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-ink-2">{t('skin.ambient')}</span>
              <div className="flex rounded-sm border border-hairline bg-canvas p-0.5">
                {(['dynamic', 'calm'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAmbient(a)}
                    className={`rounded-[4px] px-2 py-0.5 text-[11px] transition-colors ${
                      ambient === a ? 'bg-raised font-medium text-ink' : 'text-ink-3 hover:text-ink'
                    }`}
                  >
                    {t(a === 'dynamic' ? 'skin.ambient.dynamic' : 'skin.ambient.calm')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}