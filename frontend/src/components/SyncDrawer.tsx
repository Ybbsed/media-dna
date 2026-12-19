import { useEffect, useRef, useState } from 'react'
import type { CollectorRunStatus, CollectorStatus, SpotifyAuthStatus, SyncResponse } from '../types/api'
import { getSpotifyStatus } from '../lib/api'
import { formatInt, formatRelative } from '../lib/format'
import { useI18n, type TranslationKey } from '../lib/i18n'
import { sourceMeta } from '../lib/theme'
import { CloseIcon, SyncIcon } from './icons'
import { Spinner } from './Spinner'

interface SyncDrawerProps {
  open: boolean
  onClose: () => void
  collectors: CollectorStatus[]
  syncing: Record<string, boolean>
  syncErrors: Record<string, string>
  syncResults: Record<string, SyncResponse>
  onSync: (name: string) => void
  onSyncAll: () => void
  demo: boolean
}

const STATE_KEY: Record<CollectorRunStatus, TranslationKey> = {
  idle: 'sync.state.idle',
  running: 'sync.state.running',
  ok: 'sync.state.ok',
  error: 'sync.state.error',
}

export function SyncDrawer(props: SyncDrawerProps) {
  const { open, onClose, collectors, syncing, syncErrors, syncResults, onSync, onSyncAll, demo } = props
  const { t } = useI18n()
  const closeRef = useRef<HTMLButtonElement>(null)
  const [spotifyAuth, setSpotifyAuth] = useState<SpotifyAuthStatus | null>(null)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previouslyFocused?.focus()
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open || demo) return
    let cancelled = false
    getSpotifyStatus()
      .then((res) => {
        if (!cancelled) setSpotifyAuth(res)
      })
      .catch(() => {
        if (!cancelled) setSpotifyAuth(null)
      })
    return () => {
      cancelled = true
    }
  }, [open, demo])

  if (!open) return null

  const anyBusy = collectors.some((c) => syncing[c.collector_name] === true || c.status === 'running')

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t('sync.title')}
        className="drawer-in absolute inset-y-0 right-0 flex w-full max-w-sm flex-col border-l border-hairline bg-surface"
      >
        <header className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 className="text-sm font-medium">{t('sync.title')}</h2>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label={t('sync.close')}
            className="rounded-sm p-1 text-ink-2 hover:bg-raised hover:text-ink"
          >
            <CloseIcon />
          </button>
        </header>

        {demo && (
          <p className="border-b border-hairline px-5 py-3 text-xs leading-relaxed text-ink-3">
            {t('sync.demoNotice')}
          </p>
        )}

        <ul className="flex-1 divide-y divide-hairline overflow-y-auto">
          {collectors.length === 0 && <li className="px-5 py-8 text-sm text-ink-3">{t('sync.empty')}</li>}
          {collectors.map((c) => {
            const name = c.collector_name
            const busy = syncing[name] === true || c.status === 'running'
            const error = syncErrors[name] ?? c.last_error
            const result = syncResults[name]
            const isSpotify = name === 'spotify'
            const spotifyDisconnected = isSpotify && spotifyAuth && !spotifyAuth.connected
            const spotifyQuota = isSpotify && spotifyAuth?.quota_exceeded

            return (
              <li key={name} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-sm text-ink">{sourceMeta(name).label}</p>
                  <p className={`mt-0.5 text-xs ${c.status === 'error' ? 'text-ink' : 'text-ink-3'}`}>
                    {c.status === 'error' && !busy && (
                      <span className="mr-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" aria-hidden />
                    )}
                    {t(STATE_KEY[busy ? 'running' : c.status])}
                    {c.last_run_at && ` · ${t('sync.run')} ${formatRelative(c.last_run_at)}`}
                  </p>
                  {spotifyDisconnected && (
                    <p className="mt-1 text-xs text-accent">{t('sync.spotifyDisconnected')}</p>
                  )}
                  {spotifyQuota && (
                    <p className="mt-1 text-xs text-accent">{t('sync.spotifyQuota')}</p>
                  )}
                  {c.status === 'error' && c.last_success_at && (
                    <p className="mt-0.5 text-xs text-ink-3">{t('sync.lastSuccess')} {formatRelative(c.last_success_at)}</p>
                  )}
                  {error && <p className="mt-1 text-xs leading-relaxed text-ink-2">{error}</p>}
                  {result && result.status !== 'error' && (
                    <p className="num mt-1 text-xs text-ink-3">
                      +{formatInt(result.items_upserted)} {t('overview.titles')}, +{formatInt(result.events_inserted)} {t('kpi.events')}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <button
                    onClick={() => onSync(name)}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-sm border border-hairline px-2.5 py-1.5 text-xs text-ink hover:bg-raised disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-transparent"
                  >
                    {busy ? <Spinner /> : <SyncIcon />}
                    {t('sync.start')}
                  </button>
                  {isSpotify && !demo && (
                    <a
                      href="/api/auth/spotify/login"
                      className={`rounded-sm border px-2.5 py-1 text-[11px] transition-colors ${
                        spotifyDisconnected
                          ? 'border-accent/70 bg-accent/15 text-ink hover:bg-accent/25'
                          : 'border-hairline text-ink-3 hover:bg-raised hover:text-ink'
                      }`}
                    >
                      {spotifyDisconnected ? t('sync.spotifyConnect') : t('sync.spotifyReconnect')}
                    </a>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        <footer className="border-t border-hairline p-5">
          <button
            onClick={onSyncAll}
            disabled={anyBusy || collectors.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-sm bg-accent px-3 py-2 text-sm font-medium text-ink hover:brightness-110 disabled:cursor-not-allowed disabled:bg-raised disabled:text-ink-3 disabled:hover:brightness-100"
          >
            {anyBusy && <Spinner />}
            {t('sync.syncAll')}
          </button>
        </footer>
      </aside>
    </div>
  )
}