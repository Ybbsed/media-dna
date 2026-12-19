interface PlaceholderPageProps {
  title: string
  phase: string
  description: string
}

export function PlaceholderPage({ title, phase, description }: PlaceholderPageProps) {
  return (
    <div className="mx-auto max-w-xl rounded-md border border-dashed border-hairline px-8 py-14">
      <h2 className="text-lg font-medium text-ink">{title}</h2>
      <p className="mt-3 max-w-prose text-sm leading-relaxed text-ink-2">{description}</p>
      <p className="num mt-6 text-xs text-ink-3">Geplant für {phase}</p>
    </div>
  )
}
