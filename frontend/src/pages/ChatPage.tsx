import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Spinner } from '../components/Spinner'
import { errorMessage, sendChatMessage } from '../lib/api'
import { useI18n, type Lang } from '../lib/i18n'
import type { ChatToolTrace, ChatTurnPayload } from '../types/api'

interface UiMessage {
  id: number
  role: 'user' | 'model'
  text: string
  tools?: ChatToolTrace[]
  model?: string
}

const STARTER_PROMPTS: Record<Lang, readonly string[]> = {
  de: [
    'Wie viele Stunden habe ich 2026 insgesamt gezockt und welches Spiel war Nr. 1?',
    'Empfiehl mir 5 Songs, die perfekt zu meinem aktuellen Hörverhalten passen.',
    'Was waren meine Top 5 Artists der letzten 30 Tage?',
    'Welcher Film passt heute Abend zu meiner aktuellen Phase?',
    'An welchem Tag in diesem Jahr war mein Medienkonsum am höchsten?',
  ],
  en: [
    'How many hours did I play games in 2026 and what was my #1 game?',
    'Recommend 5 songs that fit my current listening habits.',
    'Who were my top 5 artists over the last 30 days?',
    'Which movie fits my current media phase tonight?',
    'On which day this year was my media consumption the highest?',
  ],
}

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      )
    }
    return <span key={idx}>{part}</span>
  })
}

function FormattedAnswer({ text }: { text: string }) {
  const lines = text.split(/\r?\n/)
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-ink-2">
      {lines.map((line, idx) => {
        const trimmed = line.trim()
        if (!trimmed) return <div key={idx} className="h-1" />
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-accent" aria-hidden />
              <span>{renderInlineBold(trimmed.slice(2))}</span>
            </div>
          )
        }
        return <p key={idx}>{renderInlineBold(trimmed)}</p>
      })}
    </div>
  )
}

export default function ChatPage() {
  const { lang, t } = useI18n()
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const nextId = useRef(1)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  const send = useCallback(
    async (rawText: string) => {
      const text = rawText.trim()
      if (!text || sending) return

      const history: ChatTurnPayload[] = messages.slice(-10).map((m) => ({
        role: m.role,
        text: m.text,
      }))

      const userMsg: UiMessage = { id: nextId.current++, role: 'user', text }
      setMessages((prev) => [...prev, userMsg])
      setInput('')
      setSending(true)
      setError(null)

      try {
        const res = await sendChatMessage(text, history)
        setMessages((prev) => [
          ...prev,
          {
            id: nextId.current++,
            role: 'model',
            text: res.answer,
            tools: res.tools_used,
            model: res.model,
          },
        ])
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setSending(false)
      }
    },
    [messages, sending],
  )

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send(input)
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col gap-4">
      {/* Kopfzeile */}
      <div className="flex items-center justify-between gap-3 rounded-md border border-hairline bg-surface px-5 py-3">
        <div>
          <p className="text-sm font-medium text-ink">YannickGPT</p>
          <p className="text-xs text-ink-3">{t('chat.subtitle')}</p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            disabled={sending}
            onClick={() => {
              setMessages([])
              setError(null)
            }}
            className="rounded-sm border border-hairline px-2.5 py-1 text-xs text-ink-2 hover:bg-raised hover:text-ink"
          >
            {t('chat.clear')}
          </button>
        )}
      </div>

      {/* Chat-Verlauf */}
      <div className="flex-1 space-y-4 overflow-y-auto rounded-md border border-hairline bg-surface p-5">
        {messages.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-ink">{t('chat.emptyHeading')}</p>
            <div className="mx-auto mt-5 flex max-w-2xl flex-wrap justify-center gap-2">
              {STARTER_PROMPTS[lang].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void send(prompt)}
                  className="rounded-sm border border-hairline bg-canvas px-3 py-1.5 text-left text-xs text-ink-2 transition-colors hover:border-ink-3 hover:text-ink"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[88%] rounded-md border px-4 py-3 ${
                  m.role === 'user'
                    ? 'border-accent/50 bg-accent/15 text-sm text-ink'
                    : 'border-hairline bg-canvas'
                }`}
              >
                {m.role === 'user' ? <p className="whitespace-pre-wrap">{m.text}</p> : <FormattedAnswer text={m.text} />}

                {m.role === 'model' && m.tools && m.tools.length > 0 && (
                  <details className="mt-3 border-t border-hairline/70 pt-2 text-[11px] text-ink-3">
                    <summary className="cursor-pointer select-none hover:text-ink-2">
                      {m.tools.length} {m.tools.length === 1 ? t('chat.dbQuerySingle') : t('chat.dbQueryPlural')}{' '}
                      {t('chat.executed')}
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {m.tools.map((tool, i) => (
                        <li key={i} className="rounded-sm bg-surface p-2">
                          <p className="text-ink-2">
                            {tool.purpose}
                            {tool.row_count != null ? ` (${tool.row_count} ${t('chat.rows')})` : ''}
                          </p>
                          {tool.sql && <code className="mt-1 block overflow-x-auto text-[10px] text-ink-3">{tool.sql}</code>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2.5 text-xs text-ink-3">
            <Spinner />
            <span>{t('chat.thinking')}</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="rounded-sm border border-accent/60 bg-accent/10 px-4 py-2.5 text-xs text-ink">{error}</div>
      )}

      {/* Eingabefeld */}
      <div className="flex items-end gap-2 rounded-md border border-hairline bg-surface p-3">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={sending}
          placeholder={t('chat.placeholder')}
          className="min-w-0 flex-1 resize-none rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-ink-3 focus:outline-none"
        />
        <button
          type="button"
          disabled={sending || !input.trim()}
          onClick={() => void send(input)}
          className="h-10 shrink-0 rounded-sm bg-accent px-4 text-xs font-medium text-ink hover:opacity-90 disabled:opacity-50"
        >
          {t('chat.send')}
        </button>
      </div>
    </div>
  )
}