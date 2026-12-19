import { useCallback, useEffect, useState } from 'react'
import { Panel, PanelMessage } from '../components/Panel'
import { Spinner } from '../components/Spinner'
import { errorMessage, generateDna, getDnaHistory, getLatestDna } from '../lib/api'
import { formatHours, formatInt, formatPercent, formatRelative } from '../lib/format'
import { MEDIA_ORDER, mediaMeta } from '../lib/theme'
import type { DnaHistoryEntry, DnaSnapshot, DnaWindowDays } from '../types/api'

const DNA_WINDOWS: ReadonlyArray<{ value: DnaWindowDays; label: string }> = [
  { value: 14, label: '14d' },
  { value: 30, label: '30d' },
  { value: 60, label: '60d' },
]

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('de-AT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso.slice(0, 10)
  }
}

export default function MediaDnaPage() {
  const [snapshot, setSnapshot] = useState<DnaSnapshot | null>(null)
  const [history, setHistory] = useState<DnaHistoryEntry[]>([])
  const [windowDays, setWindowDays] = useState<DnaWindowDays>(30)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadInitial = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [latestRes, historyRes] = await Promise.all([
        getLatestDna(),
        getDnaHistory(6).catch(() => ({ snapshots: [] as DnaHistoryEntry[] })),
      ])
      setSnapshot(latestRes.snapshot)
      if (latestRes.snapshot && (latestRes.snapshot.window_days === 14 || latestRes.snapshot.window_days === 30 || latestRes.snapshot.window_days === 60)) {
        setWindowDays(latestRes.snapshot.window_days)
      }
      setHistory(historyRes.snapshots)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadInitial()
  }, [loadInitial])

  const onGenerate = useCallback(async () => {
    setGenerating(true)
    setError(null)
    try {
      const res = await generateDna(windowDays)
      setSnapshot(res.snapshot)
      const hist = await getDnaHistory(6).catch(() => null)
      if (hist) setHistory(hist.snapshots)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setGenerating(false)
    }
  }, [windowDays])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-ink-3">
        <span className="flex items-center gap-2.5">
          <Spinner />
          Lade Media DNA …
        </span>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Aktionsleiste */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-hairline bg-surface px-5 py-3.5">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-medium text-ink">
            {snapshot ? 'Aktueller DNA-Snapshot' : 'Noch keine Media DNA erstellt'}
          </p>
          <p className="num text-xs text-ink-3">
            {snapshot ? (
              <>
                Erstellt {formatRelative(snapshot.created_at)} ({formatShortDate(snapshot.created_at)}) · {snapshot.model} ·{' '}
                {formatInt(snapshot.stats_summary.all_time_items)} Titel analysiert
              </>
            ) : (
              'Analysiert deine Games, Filme, Serien, Musik und YouTube-Videos (ohne Shorts).'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-ink-3">Phase:</span>
            <div role="radiogroup" aria-label="Phasen-Zeitraum" className="flex rounded-sm border border-hairline p-0.5">
              {DNA_WINDOWS.map((w) => {
                const selected = w.value === windowDays
                return (
                  <button
                    key={w.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={generating}
                    onClick={() => setWindowDays(w.value)}
                    className={`num rounded-[2px] px-2.5 py-1 text-xs ${
                      selected ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
                    } disabled:opacity-50`}
                  >
                    {w.label}
                  </button>
                )
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={() => void onGenerate()}
            className="inline-flex items-center gap-2 rounded-sm bg-accent px-3.5 py-1.5 text-xs font-medium text-ink transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            {generating ? (
              <>
                <Spinner />
                <span>Analysiere …</span>
              </>
            ) : (
              <span>{snapshot ? 'DNA neu generieren' : 'Erste Media DNA erstellen'}</span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-accent/60 bg-accent/10 px-4 py-3 text-xs text-ink">
          {error}
        </div>
      )}

      {!snapshot ? (
        <div className="rounded-md border border-hairline bg-surface px-6 py-16 text-center">
          <p className="text-base font-medium text-ink">Dein persönliches Medienprofil wartet</p>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-ink-2">
            Gemini verdichtet deine gesamte Bibliothek (Langzeit-DNA) gegen deine letzten {windowDays} Tage, erkennt
            Querverbindungen zwischen Medienarten und zeigt deine blinden Flecken.
          </p>
          <button
            type="button"
            disabled={generating}
            onClick={() => void onGenerate()}
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-accent px-4 py-2 text-xs font-medium text-ink hover:opacity-90 disabled:opacity-60"
          >
            {generating ? <Spinner /> : null}
            <span>{generating ? 'Analysiere Daten …' : 'Erste Media DNA erstellen'}</span>
          </button>
        </div>
      ) : (
        <SnapshotContent snapshot={snapshot} history={history} />
      )}
    </div>
  )
}

function SnapshotContent({ snapshot, history }: { snapshot: DnaSnapshot; history: DnaHistoryEntry[] }) {
  const { profile, stats_summary: stats } = snapshot

  const mediaHours = MEDIA_ORDER.filter((m) => m !== 'youtube_short')
    .map((m) => ({ type: m, hours: stats.all_time_hours[m] ?? 0 }))
    .filter((entry) => entry.hours > 0)

  return (
    <div className="space-y-6">
      {/* Archetyp-Hero */}
      <section className="relative overflow-hidden rounded-md border border-hairline bg-surface p-6 md:p-7">
        <span className="absolute inset-y-0 left-0 w-1 bg-accent" aria-hidden />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <p className="num text-[11px] uppercase tracking-[0.16em] text-ink-3">Media-Archetyp</p>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-ink md:text-3xl">
                {profile.archetype.title}
              </h2>
              <p className="mt-1.5 text-sm font-medium text-ink-2">{profile.archetype.tagline}</p>
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-ink-2">{profile.archetype.summary}</p>

            {profile.taste_keywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2">
                {profile.taste_keywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded-sm border border-hairline bg-raised px-2.5 py-1 text-xs text-ink-2"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Kompakte Datenbasis rechts */}
          {mediaHours.length > 0 && (
            <div className="w-full shrink-0 rounded-sm border border-hairline bg-raised/50 p-4 lg:w-64">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">Datenbasis (All-Time)</p>
              <ul className="mt-3 space-y-2">
                {mediaHours.map(({ type, hours }) => {
                  const meta = mediaMeta(type)
                  return (
                    <li key={type} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-ink-2">
                        <span className="size-2 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
                        {meta.label}
                      </span>
                      <span className="num text-ink">{formatHours(hours)}</span>
                    </li>
                  )
                })}
              </ul>
              <div className="mt-3 border-t border-hairline pt-2.5 text-[11px] text-ink-3">
                <span className="num">{formatInt(stats.phase_items)}</span> Titel in den letzten{' '}
                <span className="num">{snapshot.window_days}</span> Tagen
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Core Pillars */}
      <Panel title="DNA-Säulen" note={`${profile.core_pillars.length} Kernmuster`}>
        {profile.core_pillars.length === 0 ? (
          <PanelMessage>Keine Säulen im Snapshot vorhanden.</PanelMessage>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {profile.core_pillars.map((pillar) => {
              const clamped = Math.min(100, Math.max(0, pillar.weight))
              return (
                <article
                  key={pillar.name}
                  className="flex flex-col justify-between rounded-sm border border-hairline bg-raised/40 p-4"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-sm font-medium text-ink">{pillar.name}</h3>
                      <span className="num text-xs font-medium text-ink-2">{formatPercent(clamped)}</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${clamped}%` }} />
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-ink-2">{pillar.description}</p>
                  </div>
                  {pillar.evidence.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-hairline/70 pt-3">
                      {pillar.evidence.map((ev) => (
                        <span
                          key={ev}
                          className="rounded-[2px] border border-hairline bg-surface px-2 py-0.5 text-[11px] text-ink-2"
                        >
                          {ev}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </Panel>

      {/* Aktuelle Phase */}
      <Panel
        title="Aktuelle Phase"
        note={`Letzte ${profile.current_phase.window_days || snapshot.window_days} Tage vs. Langzeit-DNA`}
      >
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-medium text-ink">{profile.current_phase.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{profile.current_phase.summary}</p>
          </div>

          <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
            <div className="rounded-sm border border-hairline bg-raised/40 p-4">
              <p className="flex items-center gap-2 text-xs font-medium text-ink">
                <span className="size-2 rounded-full bg-[#10B981]" aria-hidden />
                Im Aufwind
              </p>
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {profile.current_phase.rising_themes.map((t) => (
                  <li
                    key={t}
                    className="rounded-sm border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-1 text-xs text-ink"
                  >
                    {t}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-sm border border-hairline bg-raised/40 p-4">
              <p className="flex items-center gap-2 text-xs font-medium text-ink-2">
                <span className="size-2 rounded-full bg-ink-3" aria-hidden />
                Rückläufig
              </p>
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {profile.current_phase.fading_themes.map((t) => (
                  <li
                    key={t}
                    className="rounded-sm border border-hairline bg-surface px-2.5 py-1 text-xs text-ink-3"
                  >
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </Panel>

      {/* Cross-Media-Brücken */}
      <Panel title="Cross-Media-Brücken" note="Was deine Medienarten verbindet">
        {profile.cross_media_bridges.length === 0 ? (
          <PanelMessage>Keine Cross-Media-Brücken erkannt.</PanelMessage>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {profile.cross_media_bridges.map((bridge) => (
              <article
                key={bridge.theme}
                className="flex flex-col justify-between rounded-sm border border-hairline bg-raised/40 p-4"
              >
                <div>
                  <h3 className="text-sm font-medium text-ink">{bridge.theme}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-ink-2">{bridge.explanation}</p>
                </div>
                <ul className="mt-4 space-y-1.5 border-t border-hairline/70 pt-3">
                  {bridge.connections.map((c, idx) => {
                    const meta = mediaMeta(c.media_type)
                    return (
                      <li
                        key={`${c.media_type}-${c.title}-${idx}`}
                        className="flex items-center gap-2 rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 text-xs"
                      >
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.color }}
                          aria-hidden
                        />
                        <span className="shrink-0 text-[11px] text-ink-3">{meta.label}</span>
                        <span className="truncate text-ink">{c.title}</span>
                      </li>
                    )
                  })}
                </ul>
              </article>
            ))}
          </div>
        )}
      </Panel>

      {/* Nutzungsmuster */}
      <Panel title="Nutzungsmuster & Blinde Flecken">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-sm border border-hairline bg-raised/40 p-4">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">Abschluss-Stil</p>
            <p className="mt-2 text-xs leading-relaxed text-ink-2">{profile.behavioral_patterns.completion_style}</p>
          </div>
          <div className="rounded-sm border border-hairline bg-raised/40 p-4">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">Binge vs. Graze</p>
            <p className="mt-2 text-xs leading-relaxed text-ink-2">{profile.behavioral_patterns.binge_vs_graze}</p>
          </div>
          <div className="rounded-sm border border-hairline bg-raised/40 p-4">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-3">Blinde Flecken</p>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-2">
              {profile.behavioral_patterns.blind_spots.map((spot) => (
                <li key={spot} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-accent" aria-hidden />
                  <span>{spot}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Panel>

      {/* Verlauf (nur anzeigen, wenn mehr als 1 Snapshot existiert) */}
      {history.length > 1 && (
        <Panel title="Bisherige Snapshots" note={`Letzte ${history.length}`}>
          <ul className="divide-y divide-hairline text-xs">
            {history.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <span className="text-ink">{h.archetype_title}</span>
                  <span className="num ml-2 text-ink-3">({h.window_days}d · {h.model})</span>
                </div>
                <span className="num shrink-0 text-ink-3">{formatShortDate(h.created_at)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}