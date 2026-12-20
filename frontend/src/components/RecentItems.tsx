import { useState } from 'react'
import type { RecentItemStat } from '../types/api'
import { deleteMediaItem, errorMessage, updateMediaItem } from '../lib/api'
import { clampPercent, formatHoursAsDuration, formatInt, formatPercent, formatRelative } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { mediaMeta } from '../lib/theme'
import { SourceBadge } from './Badge'

const PAGE_STEP = 50
const DONE_COLOR = '#10B981'

interface RecentItemsProps {
  items: RecentItemStat[]
  rangeDays?: number
  onMutated?: () => void
}

function Cover({ item }: { item: RecentItemStat }) {
  const [failed, setFailed] = useState(false)
  const color = mediaMeta(item.media_type).color

  if (item.cover_url && !failed) {
    let imgClass = 'max-h-16 max-w-full rounded-[3px] border border-hairline/70 object-contain'

    if (item.media_type === 'movie' || item.media_type === 'series') {
      imgClass = 'h-16 w-auto max-w-full rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'youtube') {
      imgClass = 'w-[72px] aspect-video rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'youtube_short') {
      imgClass = 'h-16 aspect-[9/16] rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'music' || item.media_type === 'twitch') {
      imgClass = 'size-14 rounded-[3px] border border-hairline/70 object-cover'
    } else if (item.media_type === 'game') {
      imgClass = 'w-[72px] h-auto max-h-16 rounded-[3px] border border-hairline/70 object-contain'
    }

    return (
      <div className="flex h-16 w-[72px] shrink-0 items-center justify-center">
        <img
          src={item.cover_url}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className={imgClass}
        />
      </div>
    )
  }

  return (
    <div className="flex h-16 w-[72px] shrink-0 items-center justify-center">
      <div
        className="flex h-14 w-11 items-center justify-center rounded-[3px] bg-raised text-lg font-medium text-ink-3"
        style={{ borderLeft: `2px solid ${color}` }}
        aria-hidden
      >
        {item.title.trim().charAt(0).toUpperCase()}
      </div>
    </div>
  )
}

export function RecentItems({ items, rangeDays = 0, onMutated }: RecentItemsProps) {
  const { t } = useI18n()
  const [pageState, setPageState] = useState<{ items: RecentItemStat[]; count: number }>({
    items,
    count: PAGE_STEP,
  })
  const [menuId, setMenuId] = useState<number | null>(null)
  const [editId, setEditId] = useState<number | null>(null)
  const [editMinutes, setEditMinutes] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const visibleCount = pageState.items === items ? pageState.count : PAGE_STEP

  if (items.length === 0) return <p className="py-6 text-sm text-ink-3">{t('recent.empty')}</p>

  const shown = items.slice(0, visibleCount)
  const remaining = items.length - shown.length

  const startEditDuration = (item: RecentItemStat) => {
    const mins = Math.round(item.duration_hours_in_range * 60)
    setMenuId(null)
    setConfirmDeleteId(null)
    setActionError(null)
    setEditId(item.id)
    setEditMinutes(String(mins))
  }

  const saveDuration = async (item: RecentItemStat) => {
    const parsed = Number(editMinutes.replace(',', '.'))
    if (!Number.isFinite(parsed) || parsed < 0) return
    setBusyId(item.id)
    setActionError(null)
    try {
      await updateMediaItem(item.id, { target_minutes: parsed, range_days: rangeDays })
      setEditId(null)
      onMutated?.()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const toggleDna = async (item: RecentItemStat) => {
    const next = item.include_in_dna === false
    setMenuId(null)
    setBusyId(item.id)
    setActionError(null)
    try {
      await updateMediaItem(item.id, { include_in_dna: next })
      onMutated?.()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const confirmDelete = async (item: RecentItemStat) => {
    setBusyId(item.id)
    setActionError(null)
    try {
      await deleteMediaItem(item.id)
      setConfirmDeleteId(null)
      setMenuId(null)
      onMutated?.()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      {actionError && (
        <p className="mb-3 rounded-sm border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-2 text-xs text-[#f87171]">
          {actionError}
        </p>
      )}
      <ul className="divide-y divide-hairline">
        {shown.map((item) => {
          const rawProgress = clampPercent(item.progress_percent)
          const progress = rawProgress !== null && rawProgress >= 95 ? 100 : rawProgress
          const isDone = progress !== null && progress >= 92
          const barColor = isDone ? DONE_COLOR : mediaMeta(item.media_type).color
          const dnaExcluded = item.include_in_dna === false
          const isBusy = busyId === item.id

          return (
            <li key={item.id} className="group py-3 first:pt-0 last:pb-0">
              <div className="flex items-center gap-4">
                <Cover item={item} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm text-ink">{item.title}</p>
                    <div className="relative flex shrink-0 items-center gap-2">
                      <time dateTime={item.last_consumed_at} className="text-xs text-ink-3">
                        {formatRelative(item.last_consumed_at)}
                      </time>
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={t('recent.actionsAria')}
                        onClick={() => {
                          setConfirmDeleteId(null)
                          setEditId(null)
                          setMenuId((cur) => (cur === item.id ? null : item.id))
                        }}
                        className={`rounded-sm border px-1.5 py-0.5 text-xs leading-none transition-opacity ${
                          menuId === item.id
                            ? 'border-ink-3/60 bg-raised text-ink opacity-100'
                            : 'border-transparent text-ink-3 opacity-60 hover:border-hairline hover:bg-raised hover:text-ink group-hover:opacity-100'
                        }`}
                      >
                        ⋯
                      </button>

                      {menuId === item.id && (
                        <div className="absolute right-0 top-7 z-20 w-52 rounded-md border border-hairline bg-surface p-1 shadow-xl">
                          <button
                            type="button"
                            onClick={() => startEditDuration(item)}
                            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left text-xs text-ink hover:bg-raised"
                          >
                            {t('recent.editDuration')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleDna(item)}
                            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left text-xs text-ink hover:bg-raised"
                          >
                            {dnaExcluded ? t('recent.includeDna') : t('recent.excludeDna')}
                          </button>
                          <div className="my-1 border-t border-hairline" />
                          <button
                            type="button"
                            onClick={() => {
                              setMenuId(null)
                              setConfirmDeleteId(item.id)
                            }}
                            className="flex w-full items-center rounded-sm px-2.5 py-1.5 text-left text-xs text-[#f87171] hover:bg-[#ef4444]/15"
                          >
                            {t('recent.delete')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <SourceBadge source={item.source} />
                    {item.creator && <p className="truncate text-xs text-ink-3">{item.creator}</p>}
                    {dnaExcluded && (
                      <span className="rounded-sm border border-hairline bg-raised px-1.5 py-0.5 text-[10px] text-ink-3">
                        {t('recent.dnaExcluded')}
                      </span>
                    )}
                  </div>

                  <p className="num mt-1.5 text-xs text-ink-3">
                    {formatHoursAsDuration(item.duration_hours_in_range)} {t('recent.inRange')},{' '}
                    {formatHoursAsDuration(item.total_hours_all_time)} {t('recent.total')}
                  </p>

                  {progress !== null && (
                    <div className="mt-2 flex items-center gap-3">
                      <div
                        className="h-[3px] flex-1 overflow-hidden rounded-full bg-hairline"
                        role="progressbar"
                        aria-label={`${t('recent.progress')} ${item.title}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(progress)}
                      >
                        <div className="h-full rounded-full" style={{ width: `${progress}%`, backgroundColor: barColor }} />
                      </div>
                      <span className={`num w-9 text-right text-xs ${isDone ? 'text-[#10B981]' : 'text-ink-3'}`}>
                        {formatPercent(progress)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {editId === item.id && (
                <div className="mt-2.5 ml-[88px] flex flex-wrap items-center gap-2 rounded-sm border border-hairline bg-canvas px-3 py-2 text-xs">
                  <label className="text-ink-2" htmlFor={`dur-${item.id}`}>
                    {t('recent.durationLabel')}:
                  </label>
                  <input
                    id={`dur-${item.id}`}
                    type="number"
                    min={0}
                    step={1}
                    value={editMinutes}
                    onChange={(e) => setEditMinutes(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void saveDuration(item)
                      if (e.key === 'Escape') setEditId(null)
                    }}
                    className="num w-24 rounded-sm border border-hairline bg-surface px-2 py-1 text-xs text-ink focus:border-ink-3 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void saveDuration(item)}
                    className="rounded-sm bg-accent px-2.5 py-1 text-xs font-medium text-white hover:brightness-110 disabled:opacity-40"
                  >
                    {t('recent.save')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditId(null)}
                    className="rounded-sm border border-hairline px-2.5 py-1 text-xs text-ink-2 hover:bg-raised hover:text-ink"
                  >
                    {t('recent.cancel')}
                  </button>
                </div>
              )}

              {confirmDeleteId === item.id && (
                <div className="mt-2.5 ml-[88px] flex flex-wrap items-center gap-2 rounded-sm border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-2 text-xs">
                  <span className="text-[#fca5a5]">{t('recent.deleteConfirm')}</span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void confirmDelete(item)}
                    className="rounded-sm bg-[#ef4444] px-2.5 py-1 text-xs font-medium text-white hover:brightness-110 disabled:opacity-40"
                  >
                    {t('recent.deleteYes')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-sm border border-hairline bg-surface px-2.5 py-1 text-xs text-ink-2 hover:bg-raised hover:text-ink"
                  >
                    {t('recent.cancel')}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {remaining > 0 && (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-hairline pt-4 text-xs">
          <span className="num text-ink-3">
            {formatInt(shown.length)} {t('recent.shownOf')} {formatInt(items.length)} {t('recent.titlesShown')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPageState({ items, count: visibleCount + PAGE_STEP })}
              className="rounded-sm border border-hairline px-3 py-1.5 text-ink hover:bg-raised"
            >
              +{Math.min(PAGE_STEP, remaining)} {t('recent.more')}
            </button>
            {remaining > PAGE_STEP && (
              <button
                type="button"
                onClick={() => setPageState({ items, count: items.length })}
                className="rounded-sm border border-hairline px-3 py-1.5 text-ink-2 hover:bg-raised hover:text-ink"
              >
                {t('recent.showAll')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}