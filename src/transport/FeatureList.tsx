import { useState } from 'react'
import type { Language } from '../lib/preferences'
const pageSize = 100
const labels = {
  en: { previous: 'Previous page', next: 'Next page', none: 'No matches', results: 'Results', search: 'Search stops' },
  pl: { previous: 'Poprzednia strona', next: 'Następna strona', none: 'Brak wyników', results: 'Wyniki', search: 'Szukaj przystanków' },
}
export function FeatureList({ items, value, onSelect, label, language }: {
  items: { id: string; label: string }[]; value?: string; onSelect: (id: string) => void; label: string; language: Language
}) {
  const t = labels[language]
  const [page, setPage] = useState(0)
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1)
  const current = Math.min(page, last)
  const start = current * pageSize
  return <div className="space-y-2">
    <select className="w-full rounded-md border border-border bg-card p-2 text-sm" size={5} aria-label={label} value={value ?? ''} onChange={e => onSelect(e.target.value)}>
      {items.slice(start, start + pageSize).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      {!items.length && <option disabled value="">{t.none}</option>}
    </select>
    <p className="feature-list-meta text-sm" aria-live="polite">{t.results}: {items.length ? start + 1 : 0}–{Math.min(start + pageSize, items.length)} / {items.length}</p>
    {last > 0 && <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded border border-border px-2 py-1 text-sm min-h-9 disabled:opacity-50" disabled={current === 0} onClick={() => setPage(current - 1)}>{t.previous}</button>
      <button type="button" className="rounded border border-border px-2 py-1 text-sm min-h-9 disabled:opacity-50" disabled={current === last} onClick={() => setPage(current + 1)}>{t.next}</button>
    </div>}
  </div>
}
