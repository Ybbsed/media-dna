import { useEffect, useState } from 'react'
import { ExtensionSteps } from '../components/ExtensionSteps'
import { Panel, PanelMessage } from '../components/Panel'
import { SettingsFields } from '../components/SettingsFields'
import { Spinner } from '../components/Spinner'
import { useSettingsDraft } from '../hooks/useSettingsDraft'
import { errorMessage, getSettings, saveSettings } from '../lib/api'
import { INGEST_TOKEN_KEY } from '../lib/token'
import type { SettingsResponse, SettingsSaveResponse } from '../types/api'

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [result, setResult] = useState<SettingsSaveResponse | null>(null)
  const draft = useSettingsDraft()

  useEffect(() => {
    let cancelled = false
    getSettings()
      .then((s) => !cancelled && setSettings(s))
      .catch((e: unknown) => !cancelled && setLoadError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [])

  if (loadError) return <PanelMessage>Einstellungen konnten nicht geladen werden: {loadError}</PanelMessage>
  if (!settings) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    )
  }

  const tokenField = settings.groups.flatMap((g) => g.fields).find((f) => f.key === INGEST_TOKEN_KEY)
  const token = INGEST_TOKEN_KEY in draft.values ? draft.values[INGEST_TOKEN_KEY] : (tokenField?.value ?? '')

  const onSave = async () => {
    setSaving(true)
    setSaveError(null)
    setResult(null)
    const keys = draft.dirtyKeys
    try {
      const res = await saveSettings(draft.payloadFor(null))
      setSettings(res.settings)
      draft.discard(keys)
      setResult(res)
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const spotifySaved = result?.saved_keys.some((k) => k.startsWith('SPOTIFY_')) ?? false

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <p className="max-w-prose text-sm leading-relaxed text-ink-2">
        Alle Angaben liegen lokal in der Datei <span className="num text-ink">.env</span> im Projektordner. Geheime Werte
        werden nach dem Speichern nie wieder angezeigt.
      </p>

      {settings.groups.map((g) => (
        <Panel key={g.id} title={g.title} note={g.optional ? 'optional' : undefined}>
          <p className="mb-5 max-w-prose text-xs leading-relaxed text-ink-3">{g.description}</p>
          <SettingsFields
            fields={g.fields}
            values={draft.values}
            cleared={draft.cleared}
            onChange={draft.setValue}
            onToggleClear={draft.toggleClear}
          />
        </Panel>
      ))}

      <Panel title="YouTube-Erweiterung">
        <ExtensionSteps token={token} />
      </Panel>

      <div className="sticky bottom-0 -mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-hairline bg-surface px-5 py-3 shadow-[0_-12px_16px_-8px_var(--color-canvas)]">
        <button
          type="button"
          onClick={() => void onSave()}
          disabled={!draft.dirty || saving}
          className="flex items-center gap-2 rounded-sm bg-accent px-4 py-1.5 text-sm font-medium text-white hover:brightness-110 disabled:cursor-default disabled:opacity-40"
        >
          {saving && <Spinner />}
          Änderungen speichern
        </button>
        <div className="min-w-0 flex-1 text-xs leading-relaxed" role="status">
          {saveError && <p className="text-[#f87171]">{saveError}</p>}
          {!saveError && draft.dirty && <p className="text-ink-3">Ungespeicherte Änderungen.</p>}
          {!saveError && !draft.dirty && result && <p className="text-ink-2">Gespeichert.</p>}
          {result?.restart_required && (
            <p className="text-[#f59e0b]">Host, Port, Datenbank oder Pipe wurden geändert – starte Media DNA neu, damit das greift.</p>
          )}
          {result?.warnings.map((w) => (
            <p key={w} className="text-[#f59e0b]">
              {w}
            </p>
          ))}
          {spotifySaved && <p className="text-ink-2">Spotify-Zugangsdaten gespeichert. Öffne oben „Sync“ und wähle „Verbinden“.</p>}
        </div>
      </div>
    </div>
  )
}
