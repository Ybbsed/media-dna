import type { ReactNode } from 'react'

interface PanelProps {
  title: string
  note?: ReactNode
  className?: string
  children: ReactNode
}

export function Panel({ title, note, className = '', children }: PanelProps) {
  return (
    <section className={`rounded-md border border-hairline bg-surface ${className}`}>
      <header className="flex items-baseline justify-between gap-4 px-5 pt-4">
        <h2 className="text-sm font-medium text-ink">{title}</h2>
        {note ? <span className="num text-xs text-ink-3">{note}</span> : null}
      </header>
      <div className="p-5 pt-4">{children}</div>
    </section>
  )
}

export function PanelMessage({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-ink-3">{children}</p>
}
