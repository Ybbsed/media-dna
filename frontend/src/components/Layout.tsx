import { useEffect, useState, type ReactNode } from 'react'
import type { CollectorStatus, HealthResponse, LiveNowInfo, RangeDays, SyncResponse } from '../types/api'
import { hrefFor, ROUTES, type Route } from '../lib/route'
import { formatRelative } from '../lib/format'
import { useI18n, type TranslationKey } from '../lib/i18n'
import { useSkin } from '../lib/skins'
import { mediaMeta } from '../lib/theme'
import { ChatIcon, DiscoveryIcon, DnaIcon, OverviewIcon, RadarIcon, ReviewIcon, SettingsIcon, SyncIcon } from './icons'
import { LiveNow } from './LiveNow'
import { SkinAtmosphere } from './SkinAtmosphere'
import { SkinPicker } from './SkinPicker'
import { Spinner } from './Spinner'
import { SyncDrawer } from './SyncDrawer'

const NAV_META: Record<Route, { labelKey: TranslationKey; icon: ReactNode }> = {
  overview: { labelKey: 'nav.overview', icon: <OverviewIcon /> },
  review: { labelKey: 'nav.review', icon: <ReviewIcon /> },
  chat: { labelKey: 'nav.chat', icon: <ChatIcon /> },
  'media-dna': { labelKey: 'nav.media-dna', icon: <DnaIcon /> },
  discovery: { labelKey: 'nav.discovery', icon: <DiscoveryIcon /> },
  'release-radar': { labelKey: 'nav.release-radar', icon: <RadarIcon /> },
  settings: { labelKey: 'nav.settings', icon: <SettingsIcon /> },
}

const NAV_GROUPS: ReadonlyArray<{ titleKey: TranslationKey; routes: readonly Route[] }> = [
  { titleKey: 'nav.section.analytics', routes: ['overview', 'review'] },
  { titleKey: 'nav.section.intelligence', routes: ['media-dna', 'chat', 'discovery', 'release-radar'] },
  { titleKey: 'nav.section.system', routes: ['settings'] },
]

const RANGES: ReadonlyArray<{ value: RangeDays; label: string }> = [
  { value: 7, label: '7d' },
  { value: 14, label: '14d' },
  { value: 30, label: '30d' },
  { value: 90, label: '90d' },
  { value: 365, label: '1y' },
  { value: 0, label: 'All' },
]

interface LayoutProps {
  route: Route
  days: RangeDays
  onDaysChange: (d: RangeDays) => void
  health: HealthResponse | null
  healthChecked: boolean
  demo: boolean
  collectors: CollectorStatus[]
  syncing: Record<string, boolean>
  syncErrors: Record<string, string>
  syncResults: Record<string, SyncResponse>
  onSync: (name: string) => void
  onSyncAll: () => void
  liveNow?: LiveNowInfo | null
  children: ReactNode
}

function BrandMark() {
  const { skin } = useSkin()
  const showEmoji = skin.badge !== 'clean' && skin.id !== 'eink'
  return (
    <span
      className="dna-brand-mark flex size-8 shrink-0 items-center justify-center rounded-sm border border-accent/40 bg-accent/15 text-accent transition-shadow"
      aria-hidden
    >
      {showEmoji ? (
        <span className="text-[15px] leading-none">{skin.icon}</span>
      ) : (
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M3 10h2.5l2-5 3 10 2.2-6 1.8 1H17" />
        </svg>
      )}
    </span>
  )
}

export function Layout(props: LayoutProps) {
  const { route, days, onDaysChange, health, healthChecked, demo, collectors, syncing, liveNow, children } = props
  const { lang, setLang, t } = useI18n()
  const { skin } = useSkin()
  const [drawerOpen, setDrawerOpen] = useState(false)

  // Live-Ambient-Farbe sanft an das aktiv laufende Medium anpassen
  useEffect(() => {
    const activeColor =
      liveNow && liveNow.state === 'playing'
        ? mediaMeta(liveNow.media_type).color
        : skin.tokens.accent
    document.documentElement.style.setProperty('--live-color', activeColor)
  }, [liveNow, skin.tokens.accent])

  const anySyncing = Object.values(syncing).some(Boolean)
  const lastSync =
    collectors
      .map((c) => c.last_success_at)
      .filter((x): x is string => x !== null)
      .sort()
      .at(-1) ?? null

  const rangeActive = route === 'overview'

  return (
    <div className="dna-stage flex h-full overflow-hidden">
      <SkinAtmosphere />
      {/* Desktop Sidebar */}
      <aside className="dna-sidebar relative z-20 hidden w-60 shrink-0 flex-col md:flex">
        <div className="flex h-16 items-center justify-between gap-2 border-b border-hairline/70 px-5">
          <a href={hrefFor('overview')} className="dna-brand-link flex items-center gap-2.5">
            <BrandMark />
            <div className="leading-tight">
              <span className="block text-[14px] font-semibold tracking-tight text-ink">Media DNA</span>
              <span className="num block text-[10px] text-ink-3">{skin.name}</span>
            </div>
          </a>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label={t('nav.aria')}>
          {NAV_GROUPS.map((group) => (
            <div key={group.titleKey} className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">
                {t(group.titleKey)}
              </p>
              {group.routes.map((r) => (
                <NavLink key={r} route={r} active={r === route} />
              ))}
            </div>
          ))}
        </nav>

        <div className="mt-auto space-y-3 border-t border-hairline/70 p-4 text-xs leading-relaxed text-ink-3">
          <div className="flex items-center justify-between gap-2">
            <span>{t('lang.label')}</span>
            <div
              role="radiogroup"
              aria-label={t('lang.label')}
              className="flex rounded-sm border border-hairline bg-canvas/70 p-0.5"
            >
              {(['de', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  role="radio"
                  aria-checked={lang === code}
                  onClick={() => setLang(code)}
                  className={`rounded-[4px] px-2 py-0.5 text-[11px] font-medium uppercase transition-colors ${
                    lang === code ? 'bg-raised text-ink' : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
          <StatusLine health={health} checked={healthChecked} />
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="dna-header sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-2.5 px-5 py-3 md:px-8">
          <div className="mr-auto flex min-w-0 items-center gap-3">
            <span className="md:hidden">
              <BrandMark />
            </span>
            <h1 className="truncate text-[16px] font-semibold tracking-tight text-ink">
              {t(NAV_META[route].labelKey)}
            </h1>
          </div>

          <div className="order-last flex w-full items-center md:order-none md:w-auto">
            <div className="min-w-0 max-w-full">
              <LiveNow info={liveNow} />
            </div>
          </div>

          {demo && (
            <span
              title={t('header.demoTitle')}
              className="rounded-sm border border-dashed border-ink-3 px-2 py-1 text-xs text-ink-2"
            >
              {t('header.demo')}
            </span>
          )}

          {rangeActive && (
            <div
              role="radiogroup"
              aria-label={t('header.range')}
              className="flex rounded-sm border border-hairline bg-surface/80 p-0.5"
            >
              {RANGES.map((p) => {
                const selected = p.value === days
                return (
                  <button
                    key={p.value}
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onDaysChange(p.value)}
                    className={`num rounded-[4px] px-2.5 py-1 text-xs transition-colors ${
                      selected
                        ? 'bg-accent font-medium text-white shadow-sm'
                        : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    {p.label}
                  </button>
                )
              })}
            </div>
          )}

          <SkinPicker align="right" />

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-sm border border-hairline bg-surface/80 px-3 py-1.5 text-xs text-ink transition-colors hover:border-ink-3/60 hover:bg-raised"
          >
            {anySyncing ? <Spinner /> : <SyncIcon />}
            <span>{anySyncing ? t('header.syncing') : t('header.sync')}</span>
            {!anySyncing && <span className="hidden text-ink-3 lg:inline">{formatRelative(lastSync)}</span>}
          </button>
        </header>

        {/* Mobile Nav */}
        <nav
          className="flex gap-1 overflow-x-auto border-b border-hairline bg-surface/90 px-3 py-2 backdrop-blur-md md:hidden"
          aria-label={t('nav.aria')}
        >
          {ROUTES.map((r) => (
            <NavLink key={r} route={r} active={r === route} compact />
          ))}
        </nav>

        <main className="flex-1 overflow-y-auto px-5 py-6 md:px-8 md:py-7">{children}</main>
      </div>

      <SyncDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        collectors={collectors}
        syncing={syncing}
        syncErrors={props.syncErrors}
        syncResults={props.syncResults}
        onSync={props.onSync}
        onSyncAll={props.onSyncAll}
        demo={demo}
      />
    </div>
  )
}

function NavLink({ route, active, compact = false }: { route: Route; active: boolean; compact?: boolean }) {
  const { t } = useI18n()
  const item = NAV_META[route]
  return (
    <a
      href={hrefFor(route)}
      aria-current={active ? 'page' : undefined}
      className={`relative flex items-center gap-2.5 rounded-sm px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-all ${
        active
          ? 'bg-raised text-ink shadow-[inset_0_0_0_1px_var(--color-hairline)]'
          : 'text-ink-2 hover:bg-raised/55 hover:text-ink'
      }`}
    >
      {active && !compact && (
        <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-accent" aria-hidden />
      )}
      <span className={active ? 'text-accent' : 'text-ink-3'}>{item.icon}</span>
      <span>{t(item.labelKey)}</span>
    </a>
  )
}

function StatusLine({ health, checked }: { health: HealthResponse | null; checked: boolean }) {
  const { t } = useI18n()
  if (!checked) return <p>{t('status.checking')}</p>
  if (!health) {
    return (
      <p className="flex items-center gap-2 text-ink-3">
        <span className="size-2 rounded-full border border-ink-3" aria-hidden />
        {t('status.offline')}
      </p>
    )
  }
  return (
    <div className="space-y-0.5 rounded-sm border border-hairline/70 bg-canvas/50 px-2.5 py-2">
      <p className="flex items-center gap-2 text-ink-2">
        <span
          className="size-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.75)]"
          aria-hidden
        />
        <span>{t('status.connected')}</span>
      </p>
      <p className="num text-[11px] text-ink-3">
        v{health.version} · DB {health.db_connected ? t('status.dbOk') : t('status.dbDisconnected')}
      </p>
    </div>
  )
}