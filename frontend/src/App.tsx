import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Layout } from './components/Layout'
import { SetupWizard } from './components/SetupWizard'
import { useHealth } from './hooks/useHealth'
import { useResource } from './hooks/useResource'
import { errorMessage, getCollectors, getOverview, getSettings, syncCollector } from './lib/api'
import { LanguageProvider } from './components/LanguageProvider'
import { useI18n } from './lib/i18n'
import { useHashRoute } from './lib/route'
import type { MediaType, RangeDays, SettingsResponse, SyncResponse } from './types/api'
import ChatPage from './pages/ChatPage'
import DiscoveryPage from './pages/DiscoveryPage'
import MediaDnaPage from './pages/MediaDnaPage'
import OverviewPage from './pages/OverviewPage'
import ReleaseRadarPage from './pages/ReleaseRadarPage'
import ReviewPage from './pages/ReviewPage'
import SettingsPage from './pages/SettingsPage'

type SetupState = { status: 'unknown' } | { status: 'required'; settings: SettingsResponse } | { status: 'done' }

function AppInner() {
  const { t } = useI18n()
  const [route] = useHashRoute()
  const [days, setDays] = useState<RangeDays>(30)
  const [mediaType, setMediaType] = useState<MediaType | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [showAllHistory, setShowAllHistory] = useState(false)

  useEffect(() => {
    const tmr = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250)
    return () => clearTimeout(tmr)
  }, [searchInput])

  const handleMediaTypeChange = useCallback((m: MediaType | null) => {
    setMediaType(m)
    setShowAllHistory(false)
  }, [])

  const { health, checked } = useHealth()
  const limit = showAllHistory ? 0 : 30
  const overview = useResource(
    () => getOverview({ days, mediaType, q: debouncedSearch, limit }),
    [days, mediaType ?? '', debouncedSearch, limit],
    { pollMs: 15_000 },
  )
  const collectors = useResource(getCollectors, [], { pollMs: 20_000 })
  const { reload: reloadOverview } = overview
  const { reload: reloadCollectors } = collectors

  const demo = overview.demo || collectors.demo

  const wasOnline = useRef(false)
  const online = health !== null
  useEffect(() => {
    if (online && !wasOnline.current && demo) {
      reloadOverview()
      reloadCollectors()
    }
    wasOnline.current = online
  }, [online, demo, reloadOverview, reloadCollectors])

  const [setup, setSetup] = useState<SetupState>({ status: 'unknown' })
  useEffect(() => {
    if (!online || setup.status !== 'unknown') return
    let cancelled = false
    getSettings()
      .then((s) => !cancelled && setSetup(s.setup_required ? { status: 'required', settings: s } : { status: 'done' }))
      .catch(() => {
        /* Backend noch nicht bereit oder Einstellungen nicht erreichbar: App normal anzeigen */
      })
    return () => {
      cancelled = true
    }
  }, [online, setup.status])

  const [syncing, setSyncing] = useState<Record<string, boolean>>({})
  const [syncErrors, setSyncErrors] = useState<Record<string, string>>({})
  const [syncResults, setSyncResults] = useState<Record<string, SyncResponse>>({})

  const runSync = useCallback(async (name: string) => {
    setSyncing((s) => ({ ...s, [name]: true }))
    setSyncErrors((e) => {
      const { [name]: _removed, ...rest } = e
      return rest
    })
    try {
      const { data } = await syncCollector(name)
      setSyncResults((r) => ({ ...r, [name]: data }))
      if (data.status === 'error') setSyncErrors((e) => ({ ...e, [name]: t('header.syncFailed') }))
    } catch (err) {
      setSyncErrors((e) => ({ ...e, [name]: errorMessage(err) }))
    } finally {
      setSyncing((s) => ({ ...s, [name]: false }))
    }
  }, [t])

  const refreshAll = useCallback(() => {
    reloadCollectors()
    reloadOverview()
  }, [reloadCollectors, reloadOverview])

  const onSync = useCallback(
    async (name: string) => {
      await runSync(name)
      refreshAll()
    },
    [runSync, refreshAll],
  )

  const collectorList = useMemo(() => collectors.data ?? [], [collectors.data])
  const onSyncAll = useCallback(async () => {
    for (const c of collectorList) await runSync(c.collector_name)
    refreshAll()
  }, [collectorList, runSync, refreshAll])

  if (setup.status === 'required') {
    return <SetupWizard initial={setup.settings} onFinished={() => setSetup({ status: 'done' })} />
  }

  return (
    <Layout
      route={route}
      days={days}
      onDaysChange={setDays}
      health={health}
      healthChecked={checked}
      demo={demo}
      collectors={collectorList}
      syncing={syncing}
      syncErrors={syncErrors}
      syncResults={syncResults}
      onSync={(name) => void onSync(name)}
      onSyncAll={() => void onSyncAll()}
      liveNow={overview.data?.live_now ?? null}
    >
      {route === 'overview' && (
        <OverviewPage
          resource={overview}
          mediaType={mediaType}
          onMediaTypeChange={handleMediaTypeChange}
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          showAllHistory={showAllHistory}
          onToggleShowAllHistory={() => setShowAllHistory((v) => !v)}
        />
      )}
      {route === 'review' && <ReviewPage />}
      {route === 'media-dna' && <MediaDnaPage />}
      {route === 'chat' && <ChatPage />}
      {route === 'discovery' && <DiscoveryPage />}
      {route === 'release-radar' && <ReleaseRadarPage />}
      {route === 'settings' && <SettingsPage />}
    </Layout>
  )
}

export default function App() {
  return (
    <LanguageProvider>
      <AppInner />
    </LanguageProvider>
  )
}