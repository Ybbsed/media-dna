import { useState, type ReactNode } from 'react'
import type { CollectorStatus, HealthResponse, LiveNowInfo, RangeDays, SyncResponse } from '../types/api'
import { hrefFor, ROUTES, type Route } from '../lib/route'
import { formatRelative } from '../lib/format'
import { useI18n, type TranslationKey } from '../lib/i18n'
import { ChatIcon, DiscoveryIcon, DnaIcon, OverviewIcon, RadarIcon, ReviewIcon, SettingsIcon, SyncIcon } from './icons'
import { LiveNow } from './LiveNow'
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

export function Layout(props: LayoutProps) {
  const { route, days, onDaysChange, health, healthChecked, demo, collectors, syncing, liveNow, children } = props
  const { lang, setLang, t } = useI18n()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const anySyncing = Object.values(syncing).some(Boolean)
  const lastSync = collectors
    .map((c) => c.last_success_at)
    .filter((x): x is string => x !== null)
    .sort()
    .at(-1) ?? null

  const rangeActive = route === 'overview'

  return (
    <div className="flex h-full">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-hairline bg-surface md:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-hairline px-5">
          <span className="size-2.5 rounded-[2px] bg-accent" aria-hidden />
          <span className="text-[15px] font-semibold tracking-tight">Media DNA</span>
        </div>
        <nav className="flex flex-col gap-0.5 p-3" aria-label={t('nav.aria')}>
          {ROUTES.map((r) => (
            <NavLink key={r} route={r} active={r === route} />
          ))}
        </nav>
        <div className="mt-auto space-y-3 border-t border-hairline p-5 text-xs leading-relaxed text-ink-3">
          <div className="flex items-center justify-between gap-2">
            <span>{t('lang.label')}</span>
            <div
              role="radiogroup"
              aria-label={t('lang.label')}
              className="flex rounded-sm border border-hairline p-0.5"
            >
              {(['de', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  role="radio"
                  aria-checked={lang === code}
                  onClick={() => setLang(code)}
                  className={`rounded-[2px] px-2 py-0.5 text-[11px] font-medium uppercase ${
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

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-hairline bg-canvas px-5 py-2.5 md:px-8">
          <h1 className="mr-auto min-w-0 text-[15px] font-medium">{t(NAV_META[route].labelKey)}</h1>

          <div className="order-last flex w-full items-center md:order-none md:w-auto">
            <div className="min-w-0 max-w-full text-xs">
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

          <div
            role="radiogroup"
            aria-label={t('header.range')}
            className={`flex rounded-sm border border-hairline p-0.5 ${rangeActive ? '' : 'opacity-40'}`}
          >
            {RANGES.map((p) => {
              const selected = p.value === days
              return (
                <button
                  key={p.value}
                  role="radio"
                  aria-checked={selected}
                  disabled={!rangeActive}
                  onClick={() => onDaysChange(p.value)}
                  className={`num rounded-[2px] px-2.5 py-1 text-xs ${
                    selected ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
                  } disabled:cursor-default`}
                >
                  {p.label}
                </button>
              )
            })}
          </div>

          <button
            onClick={() => setDrawerOpen(true)}
            className="flex items-center gap-2 rounded-sm border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-raised"
          >
            {anySyncing ? <Spinner /> : <SyncIcon />}
            <span>{anySyncing ? t('header.syncing') : t('header.sync')}</span>
            {!anySyncing && <span className="text-ink-3">{formatRelative(lastSync)}</span>}
          </button>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-hairline bg-surface px-3 py-2 md:hidden" aria-label={t('nav.aria')}>
          {ROUTES.map((r) => (
            <NavLink key={r} route={r} active={r === route} compact />
          ))}
        </nav>

        <main className="flex-1 overflow-y-auto px-5 py-6 md:px-8">{children}</main>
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
      className={`relative flex items-center gap-2.5 rounded-sm px-3 py-2 text-sm whitespace-nowrap ${
        active ? 'bg-raised text-ink' : 'text-ink-2 hover:bg-raised/60 hover:text-ink'
      }`}
    >
      {active && !compact && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" aria-hidden />}
      {item.icon}
      <span>{t(item.labelKey)}</span>
    </a>
  )
}

function StatusLine({ health, checked }: { health: HealthResponse | null; checked: boolean }) {
  const { t } = useI18n()
  if (!checked) return <p>{t('status.checking')}</p>
  if (!health) {
    return (
      <p className="flex items-center gap-2">
        <span className="size-2 rounded-full border border-ink-3" aria-hidden />
        {t('status.offline')}
      </p>
    )
  }
  return (
    <div className="space-y-1">
      <p className="flex items-center gap-2 text-ink-2">
        <span
          className="size-2 rounded-full bg-[#10B981] shadow-[0_0_6px_rgba(16,185,129,0.7)]"
          aria-hidden
        />
        {t('status.connected')}
      </p>
      <p className="num">
        v{health.version} · DB {health.db_connected ? t('status.dbOk') : t('status.dbDisconnected')}
      </p>
    </div>
  )
}