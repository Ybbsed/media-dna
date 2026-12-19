import { useState } from 'react'

export function ExtensionSteps({ token }: { token: string }) {
  const [copied, setCopied] = useState(false)
  const hasToken = token.trim() !== '' && token !== 'changeme-local-token'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(token)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* Zwischenablage nicht verfügbar */
    }
  }

  return (
    <div className="space-y-4 text-sm leading-relaxed text-ink-2">
      <p className="max-w-prose">
        Die Erweiterung sendet deine YouTube-Watchtime lokal an Media DNA. Sie läuft in Brave, Chrome und anderen
        Chromium-Browsern und liegt im Ordner <span className="num text-ink">extension</span> des Projekts.
      </p>
      <ol className="list-decimal space-y-2 pl-5 marker:text-ink-3">
        <li>
          Öffne <span className="num text-ink">brave://extensions</span> (Chrome: <span className="num text-ink">chrome://extensions</span>)
          und aktiviere den Entwicklermodus.
        </li>
        <li>Wähle „Entpackte Erweiterung laden“ und den Ordner „extension“.</li>
        <li>Die Optionen öffnen sich automatisch. Füge dort diesen Token ein und speichere:</li>
      </ol>
      <div className="flex items-center gap-2">
        <code className="num min-w-0 flex-1 truncate rounded-sm border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink">
          {hasToken ? token : 'Noch kein eigener Token gesetzt – erzeuge einen unter Allgemein & Pfade.'}
        </code>
        {hasToken && (
          <button
            type="button"
            onClick={() => void copy()}
            className="rounded-sm border border-hairline px-2.5 py-1.5 text-xs text-ink-2 hover:bg-raised hover:text-ink"
          >
            {copied ? 'Kopiert' : 'Kopieren'}
          </button>
        )}
      </div>
    </div>
  )
}
