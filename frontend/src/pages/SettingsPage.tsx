import { useCallback, useEffect, useState } from 'react'
import { ExtensionSteps } from '../components/ExtensionSteps'
import { Panel, PanelMessage } from '../components/Panel'
import { SettingsFields } from '../components/SettingsFields'
import { Spinner } from '../components/Spinner'
import { useSettingsDraft } from '../hooks/useSettingsDraft'
import {
  EXPORT_CSV_URL,
  EXPORT_JSON_URL,
  errorMessage,
  getBackupStatus,
  getSettings,
  runBackupNow,
  saveSettings,
} from '../lib/api'
import { formatInt, formatRelative } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { INGEST_TOKEN_KEY } from '../lib/token'
import type { BackupStatusResponse, SettingsResponse, SettingsSaveResponse } from '../types/api'

export default function SettingsPage() {
  const { t } = useI18n()
  const [settings, setSettings] = useState<SettingsResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [result, setResult] = useState<SettingsSaveResponse | null>(null)
  const [backup, setBackup] = useState<BackupStatusResponse | null>(null)
  const [backingUp, setBackingUp] = useState(false)
  const [backupMsg, setBackupMsg] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null)
  const draft = useSettingsDraft()

  const loadBackup = useCallback(() => {
    getBackupStatus()
      .then((b) => setBackup(b))
      .catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    getSettings()
      .then((s) => !cancelled && setSettings(s))
      .catch((e: unknown) => !cancelled && setLoadError(errorMessage(e)))
    loadBackup()
    return () => {
      cancelled = true
    }
  }, [loadBackup])

  if (loadError) return <PanelMessage>{t('settings.loadError')} {loadError}</PanelMessage>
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
      loadBackup()
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const onBackupNow = async () => {
    setBackingUp(true)
    setBackupMsg(null)
    try {
      const res = await runBackupNow()
      if (res.status === 'created') {
        setBackupMsg({ kind: 'ok', text: `${t('backup.created')} (${res.size_mb ?? 0} MB)` })
      } else if (res.status === 'up_to_date') {
        setBackupMsg({ kind: 'ok', text: t('backup.upToDate') })
      } else {
        setBackupMsg({ kind: 'warn', text: res.reason || t('backup.unavailable') })
      }
      loadBackup()
    } catch (err) {
      setBackupMsg({ kind: 'err', text: errorMessage(err) })
    } finally {
      setBackingUp(false)
    }
  }

  const spotifySaved = result?.saved_keys.some((k) => k.startsWith('SPOTIFY_')) ?? false

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <p className="max-w-prose text-sm leading-relaxed text-ink-2">
        {t('settings.introPrefix')} <span className="num text-ink">.env</span> {t('settings.introSuffix')}
      </p>

      {settings.groups.map((g) => (
        <Panel key={g.id} title={g.title} note={g.optional ? t('settings.optional') : undefined}>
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

      <Panel title={t('backup.title')}>
        <p className="mb-4 max-w-prose text-xs leading-relaxed text-ink-3">{t('backup.desc')}</p>

        {backup && (
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-sm border border-hairline bg-canvas p-3">
              <p className="text-[11px] uppercase tracking-wider text-ink-3">{t('backup.dbLabel')}</p>
              <p className="num mt-1 text-base font-medium text-ink">{backup.db.size_mb.toFixed(2)} MB</p>
              <p className="num mt-0.5 text-xs text-ink-3">
                {formatInt(backup.db.media_items)} {t('backup.items')} · {formatInt(backup.db.events)} {t('backup.events')}
              </p>
            </div>

            <div className="rounded-sm border border-hairline bg-canvas p-3">
              <p className="text-[11px] uppercase tracking-wider text-ink-3">{t('backup.latestLabel')}</p>
              {backup.latest ? (
                <>
                  <p className="mt-1 text-base font-medium text-ink">{formatRelative(backup.latest.modified_at)}</p>
                  <p className="num mt-0.5 truncate text-xs text-ink-3" title={backup.latest.filename}>
                    {backup.latest.filename} ({backup.latest.size_mb.toFixed(2)} MB)
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-ink-2">
                  {backup.available ? t('backup.none') : t('backup.unavailable')}
                </p>
              )}
            </div>

            <div className="rounded-sm border border-hairline bg-canvas p-3">
              <p className="text-[11px] uppercase tracking-wider text-ink-3">{t('backup.archiveLabel')}</p>
              <p className="num mt-1 text-base font-medium text-ink">
                {formatInt(backup.count)} {t('backup.files')}
              </p>
              <p className="num mt-0.5 truncate text-xs text-ink-3" title={backup.backup_dir}>
                {backup.backup_dir}
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={backingUp}
            onClick={() => void onBackupNow()}
            className="inline-flex items-center gap-2 rounded-sm bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-40"
          >
            {backingUp && <Spinner />}
            {backingUp ? t('backup.running') : t('backup.runNow')}
          </button>
          <a
            href={EXPORT_JSON_URL}
            download
            className="rounded-sm border border-hairline bg-surface px-3.5 py-1.5 text-xs text-ink hover:bg-raised"
          >
            {t('backup.exportJson')}
          </a>
          <a
            href={EXPORT_CSV_URL}
            download
            className="rounded-sm border border-hairline bg-surface px-3.5 py-1.5 text-xs text-ink hover:bg-raised"
          >
            {t('backup.exportCsv')}
          </a>
        </div>

        {backupMsg && (
          <p
            className={`mt-3 text-xs ${
              backupMsg.kind === 'err'
                ? 'text-[#f87171]'
                : backupMsg.kind === 'warn'
                  ? 'text-[#f59e0b]'
                  : 'text-[#10B981]'
            }`}
          >
            {backupMsg.text}
          </p>
        )}
      </Panel>

      <Panel title={t('settings.ytExtension')}>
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
          {t('settings.save')}
        </button>
        <div className="min-w-0 flex-1 text-xs leading-relaxed" role="status">
          {saveError && <p className="text-[#f87171]">{saveError}</p>}
          {!saveError && draft.dirty && <p className="text-ink-3">{t('settings.unsaved')}</p>}
          {!saveError && !draft.dirty && result && <p className="text-ink-2">{t('settings.saved')}</p>}
          {result?.restart_required && (
            <p className="text-[#f59e0b]">{t('settings.restartRequired')}</p>
          )}
          {result?.warnings.map((w) => (
            <p key={w} className="text-[#f59e0b]">
              {w}
            </p>
          ))}
          {spotifySaved && <p className="text-ink-2">{t('settings.spotifySaved')}</p>}
        </div>
      </div>
    </div>
  )
}