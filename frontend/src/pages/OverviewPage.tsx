import type { ResourceState } from '../hooks/useResource'
import type { MediaType, OverviewResponse } from '../types/api'
import { Panel, PanelMessage } from '../components/Panel'
import { KpiStrip } from '../components/KpiStrip'
import { TopTags } from '../components/TopTags'
import { RecentItems } from '../components/RecentItems'
import { ActivityHeatmap } from '../components/charts/ActivityHeatmap'
import { DailyActivityChart } from '../components/charts/DailyActivityChart'
import { MediaBreakdownChart } from '../components/charts/MediaBreakdownChart'
import { formatInt } from '../lib/format'
import { useI18n } from '../lib/i18n'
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
  const { t, mediaLabel } = useI18n()
  const { data, loading, error, reload } = resource

  if (!data) {
    return error ? (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm text-ink">{t('overview.loadError')}</p>
        <p className="mt-2 text-xs leading-relaxed text-ink-3">{error}</p>
        <button
          onClick={reload}
          className="mt-5 rounded-sm border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-raised"
        >
          {t('overview.retry')}
        </button>
      </div>
    ) : (
      <p className="py-20 text-center text-sm text-ink-3">{t('overview.loading')}</p>
    )
  }

  const empty = data.kpis.total_events === 0 && data.daily_activity.every((d) => d.total_hours === 0)
  const activeLabel = mediaType ? mediaLabel(mediaType) : null
  const historyTitle = activeLabel ? `${activeLabel}${t('overview.historySuffix')}` : t('overview.history')
  const totalUnique = data.kpis.unique_titles
  const hasMoreOnServer = !showAllHistory && totalUnique > data.recent_items.length
  const loadAllSuffix = t('overview.loadAllSuffix')

  return (
    <div className="space-y-5" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('overview.filterAria')}>
          <button
            type="button"
            onClick={() => onMediaTypeChange(null)}
            className={`rounded-sm border px-2.5 py-1 text-xs transition-colors ${
              mediaType === null
                ? 'border-accent/70 bg-raised text-ink'
                : 'border-hairline bg-surface text-ink-2 hover:text-ink'
            }`}
          >
            {t('overview.all')}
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
                {mediaLabel(m)}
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
            {t('overview.resetFilter')}
          </button>
        )}
      </div>

      {error && (
        <p className="flex items-center justify-between gap-4 rounded-sm border border-hairline px-4 py-2.5 text-xs text-ink-2">
          <span>{t('overview.refreshFailed')} {error}</span>
          <button onClick={reload} className="text-ink underline underline-offset-2">
            {t('overview.retry')}
          </button>
        </p>
      )}

      <KpiStrip kpis={data.kpis} rangeDays={data.range_days} />

      {empty ? (
        <Panel title={t('overview.activity')}>
          <PanelMessage>
            {activeLabel
              ? `${t('overview.emptyForTypePrefix')} ${activeLabel} ${t('overview.emptyForTypeSuffix')}`
              : t('overview.emptyAll')}
          </PanelMessage>
        </Panel>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            <Panel
              title={activeLabel ? `${t('overview.dailyActivity')} · ${activeLabel}` : t('overview.dailyActivity')}
              note={t('overview.hoursPerDay')}
              className={mediaType ? 'lg:col-span-3' : 'lg:col-span-2'}
            >
              <DailyActivityChart data={data.daily_activity} />
            </Panel>
            {!mediaType && (
              <Panel title={t('overview.byMediaType')}>
                <MediaBreakdownChart data={data.by_media_type} />
              </Panel>
            )}
          </div>

          {(data.hourly_heatmap?.length ?? 0) > 0 && (
            <Panel
              title={activeLabel ? `${t('heatmap.title')} · ${activeLabel}` : t('heatmap.title')}
            >
              <ActivityHeatmap cells={data.hourly_heatmap ?? []} />
            </Panel>
          )}
        </>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title={historyTitle}
          note={
            <span className="num">
              {formatInt(data.recent_items.length)}
              {totalUnique > data.recent_items.length ? ` / ${formatInt(totalUnique)}` : ''} {t('overview.titles')}
            </span>
          }
          className="lg:col-span-2"
        >
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('overview.searchPlaceholder')}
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
                {showAllHistory
                  ? t('overview.compact')
                  : `${t('overview.loadAllPrefix')} ${formatInt(totalUnique)}${loadAllSuffix ? ` ${loadAllSuffix}` : ''}`}
              </button>
            )}
          </div>
          <RecentItems items={data.recent_items} rangeDays={data.range_days} onMutated={reload} />
        </Panel>
        <Panel title={t('overview.topTags')}>
          <TopTags tags={data.top_tags} />
        </Panel>
      </div>
    </div>
  )
}