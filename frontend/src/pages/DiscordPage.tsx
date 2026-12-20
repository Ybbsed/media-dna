import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Panel, PanelMessage } from '../components/Panel'
import { Spinner } from '../components/Spinner'
import { errorMessage, getDiscordStats, importDiscordByPath, uploadDiscordZip } from '../lib/api'
import { formatInt, formatPercent, formatRelative } from '../lib/format'
import { useI18n, type Lang } from '../lib/i18n'
import type { DiscordScope, DiscordStatsResponse } from '../types/api'

type PlaceTab = 'servers' | 'channels' | 'dms'

const DAYS_SHORT: Record<Lang, readonly string[]> = {
  de: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}

const WEEKDAY_EN: Record<string, string> = {
  Montag: 'Monday',
  Dienstag: 'Tuesday',
  Mittwoch: 'Wednesday',
  Donnerstag: 'Thursday',
  Freitag: 'Friday',
  Samstag: 'Saturday',
  Sonntag: 'Sunday',
}

function formatCalendarDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return lang === 'en' ? `${y}-${m}-${d}` : `${d}.${m}.${y}`
}

export default function DiscordPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n()
  const [year, setYear] = useState<number | null>(null)
  const [scope, setScope] = useState<DiscordScope>('all')
  const [data, setData] = useState<DiscordStatsResponse | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [showImportPanel, setShowImportPanel] = useState(false)
  const [zipPathInput, setZipPathInput] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [importNote, setImportNote] = useState<string | null>(null)
  const [placeTab, setPlaceTab] = useState<PlaceTab>('servers')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const reqKey = `${year ?? 'all'}:${scope}:${reloadTick}`
  const loading = loadedKey !== reqKey

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await getDiscordStats({ year, scope })
        if (cancelled) return
        setData(res)
        setError(null)
      } catch (err) {
        if (!cancelled) setError(errorMessage(err))
      } finally {
        if (!cancelled) setLoadedKey(reqKey)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [year, scope, reqKey])

  const handleFileUpload = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.zip')) {
        setError(t('discord.zipOnlyError'))
        return
      }
      setImporting(true)
      setError(null)
      setImportNote(null)
      try {
        const res = await uploadDiscordZip(file)
        setImportNote(
          `${t('discord.importDonePrefix')} ${formatInt(res.messages_imported)} ${t('discord.importDoneMid')} ${formatInt(res.channels_imported)} ${t('discord.importDoneSuffix')}`,
        )
        setShowImportPanel(false)
        setYear(null)
        setReloadTick((n) => n + 1)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setImporting(false)
      }
    },
    [t],
  )

  const handlePathImport = useCallback(async () => {
    const cleaned = zipPathInput.trim().replace(/^"(.*)"$/, '$1')
    if (!cleaned) return
    setImporting(true)
    setError(null)
    setImportNote(null)
    try {
      const res = await importDiscordByPath(cleaned)
      setImportNote(
        `${t('discord.importDonePrefix')} ${formatInt(res.messages_imported)} ${t('discord.importDoneMid')} ${formatInt(res.channels_imported)} ${t('discord.importDoneSuffix')}`,
      )
      setShowImportPanel(false)
      setZipPathInput('')
      setYear(null)
      setReloadTick((n) => n + 1)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setImporting(false)
    }
  }, [zipPathInput, t])

  const renderImporterBox = () => (
    <Panel title="Discord Recap" note={t('discord.panelNote')}>
      <div className="space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            const file = e.dataTransfer.files?.[0]
            if (file) void handleFileUpload(file)
          }}
          className={`rounded-md border border-dashed px-6 py-7 text-center transition-colors ${
            dragOver ? 'border-accent bg-accent/10' : 'border-hairline bg-canvas/60'
          }`}
        >
          <p className="text-sm font-medium text-ink">
            {importing ? t('discord.extracting') : t('discord.dropHere')}
          </p>
          <p className="mt-1.5 text-xs text-ink-3">{t('discord.dropDesc')}</p>
          <div className="mt-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleFileUpload(file)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-sm bg-accent px-4 py-1.5 text-xs font-medium text-ink hover:opacity-90 disabled:opacity-60"
            >
              {importing ? <Spinner /> : null}
              <span>{importing ? t('discord.importing') : t('discord.selectZip')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={zipPathInput}
            onChange={(e) => setZipPathInput(e.target.value)}
            placeholder={t('discord.pathPlaceholder')}
            className="min-w-0 flex-1 rounded-sm border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-ink-3 focus:border-ink-3 focus:outline-none"
          />
          <button
            type="button"
            disabled={importing || !zipPathInput.trim()}
            onClick={() => void handlePathImport()}
            className="rounded-sm border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-raised disabled:opacity-50"
          >
            {t('discord.importPath')}
          </button>
        </div>
      </div>
    </Panel>
  )

  const wrapperClass = embedded ? 'space-y-5' : 'mx-auto max-w-6xl space-y-5'

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-ink-3">
        <span className="flex items-center gap-2.5">
          <Spinner />
          {t('discord.loading')}
        </span>
      </div>
    )
  }

  return (
    <div className={wrapperClass} aria-busy={loading}>
      {error && (
        <div className="rounded-sm border border-accent/60 bg-accent/10 px-4 py-2.5 text-xs text-ink">{error}</div>
      )}
      {importNote && (
        <div className="rounded-sm border border-[#10B981]/40 bg-[#10B981]/10 px-4 py-2.5 text-xs text-ink">
          {importNote}
        </div>
      )}

      {!data?.imported ? (
        renderImporterBox()
      ) : (
        <DiscordLoadedView
          data={data}
          year={year}
          scope={scope}
          onYearChange={setYear}
          onScopeChange={setScope}
          placeTab={placeTab}
          onPlaceTabChange={setPlaceTab}
          showImportPanel={showImportPanel}
          onToggleImportPanel={() => setShowImportPanel((v) => !v)}
          importerBox={renderImporterBox()}
        />
      )}
    </div>
  )
}

function DiscordLoadedView({
  data,
  year,
  scope,
  onYearChange,
  onScopeChange,
  placeTab,
  onPlaceTabChange,
  showImportPanel,
  onToggleImportPanel,
  importerBox,
}: {
  data: DiscordStatsResponse
  year: number | null
  scope: DiscordScope
  onYearChange: (y: number | null) => void
  onScopeChange: (s: DiscordScope) => void
  placeTab: PlaceTab
  onPlaceTabChange: (tab: PlaceTab) => void
  showImportPanel: boolean
  onToggleImportPanel: () => void
  importerBox: ReactNode
}) {
  const { lang, t } = useI18n()
  const kpis = data.kpis!
  const hl = data.highlights!
  const hourly = data.hourly_activity ?? []
  const weekday = data.weekday_activity ?? []
  const maxHour = Math.max(...hourly.map((h) => h.messages), 1)
  const maxWd = Math.max(...weekday.map((w) => w.messages), 1)

  const peakWeekdayLabel = hl.peak_weekday
    ? lang === 'en'
      ? WEEKDAY_EN[hl.peak_weekday.label] ?? hl.peak_weekday.label
      : hl.peak_weekday.label
    : null

  return (
    <div className="space-y-5">
      {/* Kopfzeile mit Jahr- & Scope-Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface px-5 py-3.5">
        <div>
          <p className="text-sm font-medium text-ink">
            Discord Recap {year ?? t('discord.allTime')}
            {data.meta?.username ? ` · ${data.meta.username}` : ''}
          </p>
          <p className="num text-xs text-ink-3">
            {t('discord.imported')} {formatRelative(data.meta?.imported_at ?? null)}
            {data.meta?.first_message_at && data.meta?.last_message_at
              ? ` · ${t('discord.archive')} ${data.meta.first_message_at.slice(0, 10)} ${t('discord.to')} ${data.meta.last_message_at.slice(0, 10)}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-sm border border-hairline p-0.5">
            <button
              type="button"
              onClick={() => onYearChange(null)}
              className={`num rounded-[2px] px-2.5 py-1 text-xs ${
                year === null ? 'bg-accent text-ink' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {t('discord.allShort')}
            </button>
            {data.available_years.slice(0, 6).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => onYearChange(yr)}
                className={`num rounded-[2px] px-2.5 py-1 text-xs ${
                  year === yr ? 'bg-accent text-ink' : 'text-ink-2 hover:text-ink'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>

          <div className="flex rounded-sm border border-hairline p-0.5">
            {(
              [
                ['all', t('discord.all')],
                ['servers', t('discord.servers')],
                ['dms', t('discord.dms')],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onScopeChange(val)}
                className={`rounded-[2px] px-2.5 py-1 text-xs ${
                  scope === val ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleImportPanel}
            className="rounded-sm border border-hairline px-3 py-1 text-xs text-ink-2 hover:bg-raised hover:text-ink"
          >
            {showImportPanel ? t('discord.closeImport') : t('discord.newPackage')}
          </button>
        </div>
      </div>

      {showImportPanel && importerBox}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiBox
          label={t('discord.messages')}
          value={formatInt(kpis.total_messages)}
          sub={`${formatInt(kpis.total_attachments)} ${t('discord.attachments')} · ${formatInt(kpis.total_links)} ${t('discord.links')}`}
        />
        <KpiBox
          label={t('discord.wordsWritten')}
          value={formatInt(kpis.total_words)}
          sub={`Ø ${kpis.avg_words_per_message} ${t('discord.wordsPerMsg')}`}
        />
        <KpiBox
          label={t('discord.longestStreak')}
          value={`${formatInt(kpis.longest_streak_days)} ${t('discord.days')}`}
          sub={`${formatInt(kpis.active_days)} ${t('discord.activeDays')}`}
        />
        <KpiBox
          label={t('discord.nightOwl')}
          value={formatPercent(kpis.night_owl_percent)}
          sub={hl.peak_hour ? `${t('discord.peak')}: ${hl.peak_hour.label}` : t('discord.nightHours')}
        />
      </div>

      {/* Highlights */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-md border border-hairline bg-surface p-4 text-xs">
          <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">{t('discord.busiestDay')}</p>
          <p className="num mt-1.5 text-sm font-medium text-ink">
            {hl.busiest_day
              ? `${formatCalendarDate(hl.busiest_day.date, lang)} · ${formatInt(hl.busiest_day.messages)} ${t('discord.msgShort')}`
              : '–'}
          </p>
        </div>
        <div className="rounded-md border border-hairline bg-surface p-4 text-xs">
          <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">{t('discord.peakWeekday')}</p>
          <p className="num mt-1.5 text-sm font-medium text-ink">
            {hl.peak_weekday ? `${peakWeekdayLabel} (${formatInt(hl.peak_weekday.messages)})` : '–'}
          </p>
        </div>
        <div className="rounded-md border border-hairline bg-surface p-4 text-xs">
          <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">{t('discord.firstMessage')}</p>
          <p className="mt-1.5 truncate text-sm text-ink" title={hl.first_message?.preview ?? ''}>
            {hl.first_message ? `„${hl.first_message.preview}“` : '–'}
          </p>
          {hl.first_message && (
            <p className="num mt-0.5 truncate text-[11px] text-ink-3">
              {formatCalendarDate(hl.first_message.sent_at, lang)} · {hl.first_message.guild ?? hl.first_message.channel}
            </p>
          )}
        </div>
      </div>

      {/* Orte & Ausdruck */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title={t('discord.topPlaces')}
          note={
            <div className="flex rounded-sm border border-hairline p-0.5">
              {(
                [
                  ['servers', t('discord.servers')],
                  ['channels', t('discord.channels')],
                  ['dms', t('discord.dms')],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => onPlaceTabChange(k)}
                  className={`rounded-[2px] px-2 py-0.5 text-[11px] ${
                    placeTab === k ? 'bg-raised text-ink' : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          }
        >
          {placeTab === 'servers' &&
            ((data.top_servers?.length ?? 0) === 0 ? (
              <PanelMessage>{t('discord.noServers')}</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_servers!.map((s, idx) => (
                  <li key={s.guild_name} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="num w-4 text-right text-ink-3">{idx + 1}</span>
                      <span className="truncate text-sm text-ink">{s.guild_name}</span>
                    </span>
                    <span className="num shrink-0 text-ink-2">
                      {formatInt(s.messages)} ({formatPercent(s.share_percent)})
                    </span>
                  </li>
                ))}
              </ol>
            ))}

          {placeTab === 'channels' &&
            ((data.top_channels?.length ?? 0) === 0 ? (
              <PanelMessage>{t('discord.noChannels')}</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_channels!.map((c, idx) => (
                  <li key={`${c.guild_name}-${c.channel_name}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-ink">#{c.channel_name}</p>
                      {c.guild_name && <p className="truncate text-[11px] text-ink-3">{c.guild_name}</p>}
                    </div>
                    <span className="num shrink-0 text-ink-2">
                      {formatInt(c.messages)} {t('discord.msgShort')}
                    </span>
                  </li>
                ))}
              </ol>
            ))}

          {placeTab === 'dms' &&
            ((data.top_dms?.length ?? 0) === 0 ? (
              <PanelMessage>{t('discord.noDms')}</PanelMessage>
            ) : (
              <ol className="divide-y divide-hairline">
                {data.top_dms!.map((d, idx) => (
                  <li key={`${d.channel_name}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="num w-4 text-right text-ink-3">{idx + 1}</span>
                      <span className="truncate text-sm text-ink">{d.channel_name}</span>
                    </span>
                    <span className="num shrink-0 text-ink-2">
                      {formatInt(d.messages)} {t('discord.msgShort')}
                    </span>
                  </li>
                ))}
              </ol>
            ))}
        </Panel>

        <Panel title={t('discord.emojisWords')}>
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-[11px] uppercase tracking-[0.12em] text-ink-3">{t('discord.topEmojis')}</p>
              {(data.top_emojis?.length ?? 0) === 0 ? (
                <p className="text-xs text-ink-3">{t('discord.noEmojis')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {data.top_emojis!.map((em, idx) => (
                    <span
                      key={`${em.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-raised px-2 py-1 text-xs text-ink"
                    >
                      {em.image_url ? (
                        <img src={em.image_url} alt={em.name} className="size-4 object-contain" loading="lazy" />
                      ) : (
                        <span>{em.name}</span>
                      )}
                      {em.is_custom && <span className="text-[11px] text-ink-2">:{em.name}:</span>}
                      <span className="num text-[11px] text-ink-3">{formatInt(em.count)}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-hairline pt-3.5">
              <p className="mb-2 text-[11px] uppercase tracking-[0.12em] text-ink-3">{t('discord.topWords')}</p>
              {(data.top_words?.length ?? 0) === 0 ? (
                <p className="text-xs text-ink-3">{t('discord.noWords')}</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.top_words!.map((w) => (
                    <span
                      key={w.word}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-canvas px-2 py-0.5 text-xs text-ink-2"
                    >
                      <span>{w.word}</span>
                      <span className="num text-[11px] text-ink-3">{formatInt(w.count)}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Panel>
      </div>

      {/* Aktivitaets-Rhythmus */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title={t('discord.byHour')} note={t('discord.local24h')} className="lg:col-span-2">
          <div className="flex h-36 items-end gap-1 pt-2">
            {hourly.map((h) => {
              const pct = h.messages > 0 ? Math.max(5, Math.round((h.messages / maxHour) * 100)) : 2
              const night = h.hour >= 22 || h.hour < 5
              const hourUnit = t('discord.hourTooltip')
              return (
                <div key={h.hour} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className={`w-full rounded-t-[2px] ${night ? 'bg-accent' : 'bg-ink-2/70'}`}
                      style={{ height: `${pct}%` }}
                      title={`${String(h.hour).padStart(2, '0')}:00${hourUnit ? ` ${hourUnit}` : ''}: ${formatInt(h.messages)} ${t('discord.messages')}`}
                    />
                  </div>
                  <span className="num text-[10px] text-ink-3">{h.hour % 3 === 0 ? `${h.hour}` : ''}</span>
                </div>
              )
            })}
          </div>
        </Panel>

        <Panel title={t('discord.byWeekday')}>
          <ul className="space-y-2">
            {weekday.map((w) => {
              const pct = Math.round((w.messages / maxWd) * 100)
              const shortLabel = DAYS_SHORT[lang][w.day_index] ?? w.label
              return (
                <li key={w.day_index} className="flex items-center gap-2.5 text-xs">
                  <span className="w-7 text-ink-3">{shortLabel}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hairline">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="num w-12 text-right text-ink-2">{formatInt(w.messages)}</span>
                </li>
              )
            })}
          </ul>
        </Panel>
      </div>

      {/* Optionale Analytics */}
      {data.analytics &&
        (data.analytics.voice_joins > 0 ||
          data.analytics.reactions_added > 0 ||
          data.analytics.top_games_launched.length > 0) && (
          <Panel title={t('discord.analyticsTitle')} note={t('discord.analyticsNote')}>
            <div className="flex flex-wrap gap-6 text-xs">
              <div>
                <p className="text-ink-3">{t('discord.voiceJoins')}</p>
                <p className="num mt-0.5 text-lg font-semibold text-ink">{formatInt(data.analytics.voice_joins)}</p>
              </div>
              <div>
                <p className="text-ink-3">{t('discord.reactions')}</p>
                <p className="num mt-0.5 text-lg font-semibold text-ink">{formatInt(data.analytics.reactions_added)}</p>
              </div>
              {data.analytics.top_games_launched.length > 0 && (
                <div className="min-w-0 flex-1">
                  <p className="text-ink-3">{t('discord.topGamesLaunched')}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {data.analytics.top_games_launched.map((g) => (
                      <span key={g.game} className="rounded-sm border border-hairline bg-raised px-2 py-0.5 text-ink-2">
                        {g.game} <span className="num text-ink-3">({formatInt(g.launches)}×)</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Panel>
        )}
    </div>
  )
}

function KpiBox({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-md border border-hairline bg-surface px-4 py-3.5">
      <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">{label}</p>
      <p className="num mt-1.5 truncate text-xl font-semibold text-ink">{value}</p>
      <p className="num mt-1 truncate text-xs text-ink-3">{sub}</p>
    </div>
  )
}