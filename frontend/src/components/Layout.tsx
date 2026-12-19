import { useState, type ReactNode } from 'react'
import type { CollectorStatus, HealthResponse, LiveNowInfo, RangeDays, SyncResponse } from '../types/api'
import { hrefFor, ROUTES, type Route } from '../lib/route'
import { formatRelative } from '../lib/format'
import { ChatIcon, DiscoveryIcon, DnaIcon, OverviewIcon, RadarIcon, ReviewIcon, SettingsIcon, SyncIcon } from './icons'
import { LiveNow } from './LiveNow'
import { Spinner } from './Spinner'
import { SyncDrawer } from './SyncDrawer'

const NAV: Record<Route, { label: string; icon: ReactNode }> = {
  overview: { label: 'Overview', icon: <OverviewIcon /> },
  review: { label: 'Recap', icon: <ReviewIcon /> },
  chat: { label: 'YannickGPT', icon: <ChatIcon /> },
  'media-dna': { label: 'Media DNA', icon: <DnaIcon /> },
  discovery: { label: 'Discovery', icon: <DiscoveryIcon /> },
  'release-radar': { label: 'Release Radar', icon: <RadarIcon /> },
  settings: { label: 'Einstellungen', icon: <SettingsIcon /> },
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
        <nav className="flex flex-col gap-0.5 p-3" aria-label="Hauptnavigation">
          {ROUTES.map((r) => (
            <NavLink key={r} route={r} active={r === route} />
          ))}
        </nav>
        <div className="mt-auto border-t border-hairline p-5 text-xs leading-relaxed text-ink-3">
          <StatusLine health={health} checked={healthChecked} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-hairline bg-canvas px-5 py-2.5 md:px-8">
          <h1 className="mr-auto min-w-0 text-[15px] font-medium">{NAV[route].label}</h1>

          <div className="order-last flex w-full items-center md:order-none md:w-auto">
            <div className="min-w-0 max-w-full text-xs">
              <LiveNow info={liveNow} />
            </div>
          </div>

          {demo && (
            <span
              title="Das Backend ist nicht erreichbar – es werden Beispieldaten angezeigt."
              className="rounded-sm border border-dashed border-ink-3 px-2 py-1 text-xs text-ink-2"
            >
              Demo-Modus
            </span>
          )}

          <div
            role="radiogroup"
            aria-label="Zeitraum"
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
            <span>{anySyncing ? 'Synchronisiert …' : 'Sync'}</span>
            {!anySyncing && <span className="text-ink-3">{formatRelative(lastSync)}</span>}
          </button>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-hairline bg-surface px-3 py-2 md:hidden" aria-label="Hauptnavigation">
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
  const item = NAV[route]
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
      <span>{item.label}</span>
    </a>
  )
}

function StatusLine({ health, checked }: { health: HealthResponse | null; checked: boolean }) {
  if (!checked) return <p>Prüfe Backend …</p>
  if (!health) {
    return (
      <p className="flex items-center gap-2">
        <span className="size-2 rounded-full border border-ink-3" aria-hidden />
        Backend offline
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
        Backend verbunden
      </p>
      <p className="num">
        v{health.version} · DB {health.db_connected ? 'ok' : 'getrennt'}
      </p>
    </div>
  )
}