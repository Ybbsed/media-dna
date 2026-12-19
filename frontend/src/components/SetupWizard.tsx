import { useEffect, useRef, useState } from 'react'
import { useSettingsDraft } from '../hooks/useSettingsDraft'
import { errorMessage, saveSettings } from '../lib/api'
import { DEFAULT_INGEST_TOKEN, generateToken, INGEST_TOKEN_KEY } from '../lib/token'
import type { SettingsResponse } from '../types/api'
import { ExtensionSteps } from './ExtensionSteps'
import { SettingsFields } from './SettingsFields'
import { Spinner } from './Spinner'

interface SetupWizardProps {
  initial: SettingsResponse
  onFinished: () => void
}

const primaryBtn =
  'flex items-center gap-2 rounded-sm bg-accent px-4 py-2 text-sm font-medium text-white hover:brightness-110 disabled:cursor-default disabled:opacity-50'
const ghostBtn = 'rounded-sm border border-hairline px-4 py-2 text-sm text-ink-2 hover:bg-raised hover:text-ink disabled:opacity-50'

export function SetupWizard({ initial, onFinished }: SetupWizardProps) {
  const [settings, setSettings] = useState(initial)
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [restartNeeded, setRestartNeeded] = useState(false)
  const draft = useSettingsDraft()
  const { setValue } = draft

  // Standard-Token "changeme" durch einen zufälligen ersetzen (wird beim Schritt "Allgemein" gespeichert)
  const tokenPreset = useRef(false)
  useEffect(() => {
    if (tokenPreset.current) return
    tokenPreset.current = true
    const field = initial.groups.flatMap((g) => g.fields).find((f) => f.key === INGEST_TOKEN_KEY)
    if (field && (!field.value || field.value === DEFAULT_INGEST_TOKEN)) setValue(field, generateToken())
  }, [initial, setValue])

  const welcome = { id: 'welcome', title: 'Willkommen' }
  const steps = [
    welcome,
    ...settings.groups.map((g) => ({ id: g.id, title: g.title })),
    { id: 'extension', title: 'YouTube-Erweiterung' },
  ]
  const step = steps[index] ?? welcome
  const group = settings.groups.find((g) => g.id === step.id)
  const isLast = index === steps.length - 1
  const groupKeys = group ? group.fields.map((f) => f.key) : []
  const groupDirty = groupKeys.some((k) => draft.dirtyKeys.includes(k))

  const tokenField = settings.groups.flatMap((g) => g.fields).find((f) => f.key === INGEST_TOKEN_KEY)
  const token = INGEST_TOKEN_KEY in draft.values ? draft.values[INGEST_TOKEN_KEY] : (tokenField?.value ?? '')

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const next = () =>
    run(async () => {
      if (group && groupDirty) {
        const res = await saveSettings(draft.payloadFor(groupKeys))
        setSettings(res.settings)
        setWarnings(res.warnings)
        setRestartNeeded((r) => r || res.restart_required)
        draft.discard(groupKeys)
      } else {
        setWarnings([])
      }
      setIndex((i) => i + 1)
    })

  const finish = () =>
    run(async () => {
      await saveSettings({ values: {}, clear_keys: [], mark_setup_complete: true })
      onFinished()
    })

  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="shrink-0 border-b border-hairline bg-surface p-5 md:w-72 md:border-r md:border-b-0 md:p-6">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="size-2.5 rounded-[2px] bg-accent" aria-hidden />
          <span className="text-[15px] font-semibold tracking-tight">Media DNA</span>
        </div>
        <ol className="hidden gap-0.5 md:flex md:flex-col" aria-label="Einrichtungsschritte">
          {steps.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === index ? 'step' : undefined}
              className={`flex items-baseline gap-3 rounded-sm px-3 py-2 text-sm ${
                i === index ? 'bg-raised text-ink' : i < index ? 'text-ink-2' : 'text-ink-3'
              }`}
            >
              <span className="num w-4 text-xs">{i + 1}</span>
              <span>{s.title}</span>
            </li>
          ))}
        </ol>
        <p className="num text-xs text-ink-3 md:hidden">
          Schritt {index + 1} von {steps.length}
        </p>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto px-5 py-8 md:px-14 md:py-12">
        <div className="mx-auto max-w-3xl">
          {step.id === 'welcome' && (
            <div className="space-y-4">
              <h1 className="text-xl font-semibold tracking-tight">Willkommen bei Media DNA</h1>
              <p className="max-w-prose text-sm leading-relaxed text-ink-2">
                Media DNA sammelt lokal, was du spielst, schaust und hörst, und macht daraus Statistiken und ein
                Geschmacksprofil. Dafür braucht es ein paar Pfade und je nach Quelle Zugangsdaten.
              </p>
              <p className="max-w-prose text-sm leading-relaxed text-ink-2">
                Alle Angaben bleiben auf diesem Rechner in der Datei <span className="num text-ink">.env</span>. Jede Quelle
                ist optional: Was du jetzt auslässt, trägst du später unter „Einstellungen“ nach.
              </p>
            </div>
          )}

          {group && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">{group.title}</h1>
                <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-2">{group.description}</p>
              </div>
              <div className="rounded-md border border-hairline bg-surface p-5">
                <SettingsFields
                  fields={group.fields}
                  values={draft.values}
                  cleared={draft.cleared}
                  onChange={draft.setValue}
                  onToggleClear={draft.toggleClear}
                />
              </div>
            </div>
          )}

          {step.id === 'extension' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">YouTube-Erweiterung</h1>
                <p className="mt-2 max-w-prose text-sm text-ink-2">Optional. Ohne sie fehlen YouTube-Aufrufe in der Statistik.</p>
              </div>
              <div className="rounded-md border border-hairline bg-surface p-5">
                <ExtensionSteps token={token} />
              </div>
              {restartNeeded && (
                <p className="text-xs text-[#f59e0b]">
                  Du hast Host, Port, Datenbank oder Pipe geändert. Starte Media DNA nach der Einrichtung neu.
                </p>
              )}
            </div>
          )}

          <div className="mt-6 min-h-5 text-xs leading-relaxed" role="status">
            {error && <p className="text-[#f87171]">{error}</p>}
            {!error && warnings.map((w) => (
              <p key={w} className="text-[#f59e0b]">
                {w}
              </p>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {index > 0 && (
              <button type="button" className={ghostBtn} disabled={busy} onClick={() => setIndex((i) => i - 1)}>
                Zurück
              </button>
            )}
            {isLast ? (
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void finish()}>
                {busy && <Spinner />}
                Fertig
              </button>
            ) : (
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void next()}>
                {busy && <Spinner />}
                {step.id === 'welcome'
                  ? 'Einrichtung starten'
                  : groupDirty
                    ? 'Speichern und weiter'
                    : group?.optional
                      ? 'Überspringen'
                      : 'Weiter'}
              </button>
            )}
            {!isLast && (
              <button type="button" className="ml-auto text-xs text-ink-3 hover:text-ink-2" disabled={busy} onClick={() => void finish()}>
                Einrichtung beenden, Rest später
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
