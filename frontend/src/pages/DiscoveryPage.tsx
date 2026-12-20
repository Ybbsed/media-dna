import { useCallback, useEffect, useState } from 'react'
import { Panel, PanelMessage } from '../components/Panel'
import { Spinner } from '../components/Spinner'
import { errorMessage, generateDiscovery, getLatestDiscovery, sendDiscoveryFeedback } from '../lib/api'
import { formatRelative } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { mediaMeta } from '../lib/theme'
import type {
  DiscoveryFeedbackStatus,
  DiscoveryFilter,
  DiscoveryMode,
  DiscoveryRecommendation,
  DiscoveryResponse,
} from '../types/api'

export default function DiscoveryPage() {
  const { t, mediaLabel } = useI18n()
  const [data, setData] = useState<DiscoveryResponse | null>(null)
  const [mode, setMode] = useState<DiscoveryMode>('dna_match')
  const [mediaFilter, setMediaFilter] = useState<DiscoveryFilter>('all')
  const [view, setView] = useState<'feed' | 'saved'>('feed')
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filters: ReadonlyArray<{ value: DiscoveryFilter; label: string }> = [
    { value: 'all', label: t('discovery.mixed') },
    { value: 'game', label: mediaLabel('game') },
    { value: 'movie', label: mediaLabel('movie') },
    { value: 'series', label: mediaLabel('series') },
    { value: 'music', label: mediaLabel('music') },
    { value: 'youtube', label: mediaLabel('youtube') },
  ]

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await getLatestDiscovery()
        if (cancelled) return
        setData(res)
        if (res.batch) {
          setMode(res.batch.mode)
          setMediaFilter(res.batch.media_filter)
        }
        setError(null)
      } catch (err) {
        if (!cancelled) setError(errorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const onGenerate = useCallback(async () => {
    setGenerating(true)
    setError(null)
    try {
      const res = await generateDiscovery(mode, mediaFilter)
      setData(res)
      setView('feed')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setGenerating(false)
    }
  }, [mode, mediaFilter])

  const onFeedback = useCallback(async (item: DiscoveryRecommendation, status: DiscoveryFeedbackStatus) => {
    try {
      await sendDiscoveryFeedback(item, status)
      const fresh = await getLatestDiscovery()
      setData(fresh)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-ink-3">
        <span className="flex items-center gap-2.5">
          <Spinner />
          {t('discovery.loading')}
        </span>
      </div>
    )
  }

  const batch = data?.batch ?? null
  const saved = data?.saved ?? []

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Steuerleiste */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-hairline bg-surface px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-sm border border-hairline p-0.5">
            <button
              type="button"
              disabled={generating}
              onClick={() => setMode('dna_match')}
              className={`rounded-[2px] px-2.5 py-1 text-xs ${
                mode === 'dna_match' ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {t('discovery.dnaMatch')}
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => setMode('blind_spot')}
              className={`rounded-[2px] px-2.5 py-1 text-xs ${
                mode === 'blind_spot' ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {t('discovery.blindSpots')}
            </button>
          </div>

          <div className="flex flex-wrap rounded-sm border border-hairline p-0.5">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                disabled={generating}
                onClick={() => setMediaFilter(f.value)}
                className={`rounded-[2px] px-2.5 py-1 text-xs ${
                  mediaFilter === f.value ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView(view === 'saved' ? 'feed' : 'saved')}
            className={`rounded-sm border px-3 py-1.5 text-xs ${
              view === 'saved'
                ? 'border-accent/60 bg-raised text-ink'
                : 'border-hairline text-ink-2 hover:bg-raised hover:text-ink'
            }`}
          >
            {t('discovery.watchlist')} ({saved.length})
          </button>

          <button
            type="button"
            disabled={generating}
            onClick={() => void onGenerate()}
            className="inline-flex items-center gap-2 rounded-sm bg-accent px-3.5 py-1.5 text-xs font-medium text-ink hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            {generating ? (
              <>
                <Spinner />
                <span>{t('discovery.curating')}</span>
              </>
            ) : (
              <span>{batch ? t('discovery.newRecs') : t('discovery.createRecs')}</span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-sm border border-accent/60 bg-accent/10 px-4 py-2.5 text-xs text-ink">{error}</div>
      )}

      {view === 'saved' ? (
        <Panel title={t('discovery.watchlistTitle')} note={`${saved.length} ${t('discovery.savedCount')}`}>
          {saved.length === 0 ? (
            <PanelMessage>{t('discovery.watchlistEmpty')}</PanelMessage>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {saved.map((item) => (
                <RecommendationCard
                  key={`saved-${item.media_type}-${item.title}`}
                  item={item}
                  isSavedView
                  onFeedback={onFeedback}
                />
              ))}
            </div>
          )}
        </Panel>
      ) : !batch ? (
        <div className="rounded-md border border-hairline bg-surface px-6 py-16 text-center">
          <p className="text-base font-medium text-ink">{t('discovery.emptyTitle')}</p>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-ink-2">
            {t('discovery.emptyDesc1')} <span className="text-ink">{t('discovery.dnaMatch')}</span>{' '}
            {t('discovery.emptyDesc2')} <span className="text-ink">{t('discovery.blindSpots')}</span>{' '}
            {t('discovery.emptyDesc3')}
          </p>
          <button
            type="button"
            disabled={generating}
            onClick={() => void onGenerate()}
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-accent px-4 py-2 text-xs font-medium text-ink hover:opacity-90 disabled:opacity-60"
          >
            {generating ? <Spinner /> : null}
            <span>{generating ? t('discovery.searching') : t('discovery.createFirst')}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3 px-1">
            <p className="max-w-3xl text-sm text-ink-2">{batch.intro}</p>
            <span className="num shrink-0 text-xs text-ink-3">
              {batch.mode === 'dna_match' ? t('discovery.dnaMatch') : t('discovery.blindSpots')} ·{' '}
              {formatRelative(batch.created_at)}
            </span>
          </div>

          {batch.recommendations.length === 0 ? (
            <Panel title={t('discovery.allReviewedTitle')}>
              <PanelMessage>{t('discovery.allReviewedMsg')}</PanelMessage>
            </Panel>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {batch.recommendations.map((rec) => (
                <RecommendationCard
                  key={`${rec.media_type}-${rec.title}`}
                  item={rec}
                  isSavedView={false}
                  onFeedback={onFeedback}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function RecommendationCard({
  item,
  isSavedView,
  onFeedback,
}: {
  item: DiscoveryRecommendation
  isSavedView: boolean
  onFeedback: (item: DiscoveryRecommendation, status: DiscoveryFeedbackStatus) => Promise<void>
}) {
  const { t, mediaLabel } = useI18n()
  const [imgFailed, setImgFailed] = useState(false)
  const meta = mediaMeta(item.media_type)
  const isSaved = isSavedView || item.feedback === 'saved'

  return (
    <article className="flex flex-col justify-between gap-3 rounded-md border border-hairline bg-surface p-4">
      <div className="flex gap-4">
        <div className="shrink-0">
          {item.cover_url && !imgFailed ? (
            <img
              src={item.cover_url}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
              className={`rounded-[3px] border border-hairline/70 object-cover ${
                item.media_type === 'game'
                  ? 'h-14 w-[120px]'
                  : item.media_type === 'music' || item.media_type === 'youtube'
                    ? 'size-16'
                    : 'h-24 w-16'
              }`}
            />
          ) : (
            <div
              className="flex h-20 w-16 items-center justify-center rounded-[3px] bg-raised text-lg font-medium text-ink-3"
              style={{ borderLeft: `2px solid ${meta.color}` }}
            >
              {item.title.trim().charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
                  {mediaLabel(item.media_type)}
                </span>
                {item.year && <span className="num">· {item.year}</span>}
                {item.rating ? <span className="num">· ★ {item.rating}</span> : null}
              </div>
              <h3 className="mt-0.5 truncate text-sm font-medium text-ink">
                {item.external_url ? (
                  <a href={item.external_url} target="_blank" rel="noreferrer" className="hover:underline">
                    {item.title}
                  </a>
                ) : (
                  item.title
                )}
              </h3>
              {item.creator && item.creator.toLowerCase() !== item.title.toLowerCase() && (
                <p className="truncate text-xs text-ink-3">{item.creator}</p>
              )}
            </div>

            {item.match_score ? (
              <span className="num shrink-0 rounded-sm border border-hairline bg-raised px-2 py-0.5 text-[11px] font-medium text-ink">
                {item.match_score} %
              </span>
            ) : null}
          </div>

          {item.reason && <p className="text-xs leading-relaxed text-ink-2">{item.reason}</p>}

          {item.based_on && item.based_on.length > 0 && (
            <p className="text-[11px] text-ink-3">
              {t('discovery.becauseYouLike')} <span className="text-ink-2">{item.based_on.join(', ')}</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-3">
        <div className="flex flex-wrap gap-1.5">
          {item.vibe && (
            <span className="rounded-[2px] border border-hairline bg-raised px-2 py-0.5 text-[11px] text-ink-2">
              {item.vibe}
            </span>
          )}
          {(item.tags ?? []).slice(0, 2).map((tag) => (
            <span key={tag} className="rounded-[2px] border border-hairline px-2 py-0.5 text-[11px] text-ink-3">
              {tag}
            </span>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          {isSavedView ? (
            <>
              <button
                type="button"
                onClick={() => void onFeedback(item, 'consumed')}
                className="rounded-sm border border-hairline px-2 py-1 text-ink-2 hover:bg-raised hover:text-ink"
              >
                {t('discovery.done')}
              </button>
              <button
                type="button"
                onClick={() => void onFeedback(item, 'clear')}
                className="rounded-sm border border-hairline px-2 py-1 text-ink-3 hover:bg-raised hover:text-ink"
              >
                {t('discovery.remove')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void onFeedback(item, isSaved ? 'clear' : 'saved')}
                className={`rounded-sm border px-2 py-1 ${
                  isSaved
                    ? 'border-accent/60 bg-accent/15 text-ink'
                    : 'border-hairline text-ink-2 hover:bg-raised hover:text-ink'
                }`}
              >
                {isSaved ? t('discovery.saved') : t('discovery.save')}
              </button>
              <button
                type="button"
                onClick={() => void onFeedback(item, 'consumed')}
                className="rounded-sm border border-hairline px-2 py-1 text-ink-3 hover:bg-raised hover:text-ink"
              >
                {t('discovery.seen')}
              </button>
              <button
                type="button"
                onClick={() => void onFeedback(item, 'dismissed')}
                className="rounded-sm border border-hairline px-2 py-1 text-ink-3 hover:bg-raised hover:text-ink"
              >
                {t('discovery.dismiss')}
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  )
}