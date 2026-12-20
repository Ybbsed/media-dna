import type { ReactNode } from 'react'

interface PanelProps {
  title: string
  note?: ReactNode
  className?: string
  children: ReactNode
}

export function Panel({ title, note, className = '', children }: PanelProps) {
  return (
    <section className={`dna-panel ${className}`}>
      <header className="dna-panel-header flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[13px] font-semibold tracking-tight text-ink">{title}</h2>
        {note ? <span className="num text-xs text-ink-3">{note}</span> : null}
      </header>
      <div className="dna-panel-body">{children}</div>
    </section>
  )
}

export function PanelMessage({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-ink-3">{children}</p>
}