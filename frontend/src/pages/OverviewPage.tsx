import type { ResourceState } from '../hooks/useResource'
import type { MediaType, OverviewResponse } from '../types/api'
import { Panel, PanelMessage } from '../components/Panel'
import { KpiStrip } from '../components/KpiStrip'
import { TopTags } from '../components/TopTags'
import { RecentItems } from '../components/RecentItems'
import { DailyActivityChart } from '../components/charts/DailyActivityChart'
import { MediaBreakdownChart } from '../components/charts/MediaBreakdownChart'
import { formatInt } from '../lib/format'
import { MEDIA_ORDER, mediaMeta } from '../lib/theme'

interface OverviewPageProps {
  resource: ResourceState<OverviewResponse>
  mediaType: MediaType | null
  onMediaTypeChange: (m: MediaType | null) => void
  searchInput: string
  onSearchChange: (q: string) => void
  showAllHistory: boolean
  onToggleShowAllHistory: () => void
}

export default function OverviewPage({
  resource,
  mediaType,
  onMediaTypeChange,
  searchInput,
  onSearchChange,
  showAllHistory,
  onToggleShowAllHistory,
}: OverviewPageProps) {
  const { data, loading, error, reload } = resource

  if (!data) {
    return error ? (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-ink">Die Übersicht konnte nicht geladen werden.</p>
        <p className="mt-2 text-xs leading-relaxed text-ink-3">{error}</p>
        <button
          onClick={reload}
          className="mt-5 rounded-sm border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-raised"
        >
          Erneut versuchen
        </button>
      </div>
    ) : (
      <p className="py-20 text-center text-sm text-ink-3">Lade Übersicht …</p>
    )
  }

  const empty = data.kpis.total_events === 0 && data.daily_activity.every((d) => d.total_hours === 0)
  const activeMeta = mediaType ? mediaMeta(mediaType) : null
  const historyTitle = activeMeta ? `${activeMeta.label}-Verlauf` : 'Verlauf'
  const totalUnique = data.kpis.unique_titles
  const hasMoreOnServer = !showAllHistory && totalUnique > data.recent_items.length

  return (
    <div className="space-y-5" aria-busy={loading}>
      {/* Schlanke Medienart-Filterleiste */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Nach Medienart filtern">
          <button
            type="button"
            onClick={() => onMediaTypeChange(null)}
            className={`rounded-sm border px-2.5 py-1 text-xs transition-colors ${
              mediaType === null
                ? 'border-accent/70 bg-raised text-ink'
                : 'border-hairline bg-surface text-ink-2 hover:text-ink'
            }`}
          >
            Alle
          </button>
          {MEDIA_ORDER.map((m) => {
            const meta = mediaMeta(m)
            const selected = mediaType === m
            return (
              <button
                key={m}
                type="button"
                onClick={() => onMediaTypeChange(selected ? null : m)}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs transition-colors ${
                  selected
                    ? 'border-ink-2/60 bg-raised text-ink'
                    : 'border-hairline bg-surface text-ink-2 hover:text-ink'
                }`}
              >
                <span className="size-1.5 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
                {meta.label}
              </button>
            )
          })}
        </div>

        {(mediaType !== null || searchInput.trim() !== '') && (
          <button
            type="button"
            onClick={() => {
              onMediaTypeChange(null)
              onSearchChange('')
            }}
            className="text-xs text-ink-3 underline underline-offset-2 hover:text-ink"
          >
            Filter zurücksetzen
          </button>
        )}
      </div>

      {error && (
        <p className="flex items-center justify-between gap-4 rounded-sm border border-hairline px-4 py-2.5 text-xs text-ink-2">
          <span>Aktualisierung fehlgeschlagen: {error}</span>
          <button onClick={reload} className="text-ink underline underline-offset-2">
            Erneut versuchen
          </button>
        </p>
      )}

      <KpiStrip kpis={data.kpis} rangeDays={data.range_days} />

      {empty ? (
        <Panel title="Aktivität">
          <PanelMessage>
            {activeMeta
              ? `Für ${activeMeta.label} gibt es im gewählten Zeitraum noch keine Einträge.`
              : 'Im gewählten Zeitraum gibt es noch keine Daten. Öffne oben „Sync“ und starte einen Collector.'}
          </PanelMessage>
        </Panel>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Panel
            title={activeMeta ? `Tägliche Aktivität · ${activeMeta.label}` : 'Tägliche Aktivität'}
            note="Stunden pro Tag"
            className={mediaType ? 'lg:col-span-3' : 'lg:col-span-2'}
          >
            <DailyActivityChart data={data.daily_activity} />
          </Panel>
          {!mediaType && (
            <Panel title="Nach Medienart">
              <MediaBreakdownChart data={data.by_media_type} />
            </Panel>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title={historyTitle}
          note={
            <span className="num">
              {formatInt(data.recent_items.length)}
              {totalUnique > data.recent_items.length ? ` / ${formatInt(totalUnique)}` : ''} Titel
            </span>
          }
          className="lg:col-span-2"
        >
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Titel, Artist oder Kanal suchen …"
              className="min-w-0 flex-1 rounded-sm border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-ink-3 focus:border-ink-3 focus:outline-none"
            />
            {(hasMoreOnServer || showAllHistory) && (
              <button
                type="button"
                onClick={onToggleShowAllHistory}
                className={`shrink-0 rounded-sm border px-3 py-1.5 text-xs ${
                  showAllHistory
                    ? 'border-accent/60 bg-raised text-ink'
                    : 'border-hairline text-ink-2 hover:bg-raised hover:text-ink'
                }`}
              >
                {showAllHistory ? 'Kompakt (30)' : `Alle ${formatInt(totalUnique)} laden`}
              </button>
            )}
          </div>
          <RecentItems items={data.recent_items} />
        </Panel>
        <Panel title="Top-Tags">
          <TopTags tags={data.top_tags} />
        </Panel>
      </div>
    </div>
  )
}