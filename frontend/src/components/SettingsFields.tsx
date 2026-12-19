import { useId, useState } from 'react'
import type { SettingField } from '../types/api'
import { generateToken } from '../lib/token'

interface SettingsFieldsProps {
  fields: SettingField[]
  values: Record<string, string>
  cleared: ReadonlySet<string>
  onChange: (field: SettingField, value: string) => void
  onToggleClear: (field: SettingField) => void
}

const inputCls =
  'w-full rounded-sm border border-hairline bg-canvas px-3 py-1.5 text-sm text-ink placeholder:text-ink-3 focus:border-ink-3 focus:outline-none disabled:opacity-50'
const smallBtn = 'shrink-0 whitespace-nowrap rounded-sm border border-hairline px-2.5 py-1.5 text-xs text-ink-2 hover:bg-raised hover:text-ink'

export function SettingsFields({ fields, values, cleared, onChange, onToggleClear }: SettingsFieldsProps) {
  return (
    <div className="divide-y divide-hairline">
      {fields.map((f) => (
        <FieldRow
          key={f.key}
          field={f}
          edited={f.key in values}
          value={values[f.key] ?? (f.kind === 'secret' ? '' : (f.value ?? ''))}
          markedForRemoval={cleared.has(f.key)}
          onChange={(v) => onChange(f, v)}
          onToggleClear={() => onToggleClear(f)}
        />
      ))}
    </div>
  )
}

interface FieldRowProps {
  field: SettingField
  edited: boolean
  value: string
  markedForRemoval: boolean
  onChange: (value: string) => void
  onToggleClear: () => void
}

function FieldRow({ field, edited, value, markedForRemoval, onChange, onToggleClear }: FieldRowProps) {
  const id = useId()
  const [copied, setCopied] = useState(false)
  const isSecret = field.kind === 'secret'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* Zwischenablage nicht verfügbar – Wert ist im Feld markierbar */
    }
  }

  const placeholder = isSecret && field.has_value ? `${field.masked ?? '••••'}  gespeichert` : field.placeholder

  return (
    <div className="grid gap-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-x-8">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm text-ink">
          {field.label}
        </label>
        {field.restart_required && <span className="ml-2 text-xs text-ink-3">Neustart nötig</span>}
        {field.help && <p className="mt-1 max-w-prose text-xs leading-relaxed text-ink-3">{field.help}</p>}
      </div>

      <div className="min-w-0 space-y-1.5">
        <div className="flex gap-2">
          <input
            id={id}
            type={isSecret ? 'password' : 'text'}
            inputMode={field.kind === 'number' ? 'decimal' : undefined}
            autoComplete="off"
            spellCheck={false}
            value={value}
            disabled={markedForRemoval}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            className={`${inputCls} ${field.kind === 'token' || field.kind === 'path' || field.kind === 'number' ? 'num' : ''}`}
          />
          {field.kind === 'token' && (
            <>
              <button type="button" className={smallBtn} onClick={() => onChange(generateToken())}>
                Neu erzeugen
              </button>
              <button type="button" className={smallBtn} onClick={() => void copy()}>
                {copied ? 'Kopiert' : 'Kopieren'}
              </button>
            </>
          )}
          {isSecret && field.has_value && (
            <button type="button" className={smallBtn} onClick={onToggleClear}>
              {markedForRemoval ? 'Behalten' : 'Entfernen'}
            </button>
          )}
        </div>

        {markedForRemoval && <p className="text-xs text-ink-2">Wird beim Speichern entfernt.</p>}
        {isSecret && field.has_value && !markedForRemoval && !edited && (
          <p className="text-xs text-ink-3">Leer lassen, um den gespeicherten Wert zu behalten.</p>
        )}
        {field.kind === 'path' && !edited && field.path_exists !== null && <PathStatus field={field} />}
      </div>
    </div>
  )
}

function PathStatus({ field }: { field: SettingField }) {
  if (field.path_exists) return <p className="text-xs text-ink-3">Gefunden.</p>
  if (field.path_must_exist) return <p className="text-xs text-[#f59e0b]">Pfad nicht gefunden – Quelle wird übersprungen, bis er stimmt.</p>
  return <p className="text-xs text-ink-3">Existiert noch nicht und wird bei Bedarf angelegt.</p>
}
