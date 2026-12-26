import { useState, type ReactNode } from 'react'

export default function PagedList<T>({ items, label, children }: {
  items: T[]
  label: string
  children: (rows: T[]) => ReactNode
}) {
  const [selected, setSelected] = useState(1)
  const pages = Math.ceil(items.length / 5)
  const page = Math.max(1, Math.min(selected, pages))
  return <>
    {children(items.slice((page - 1) * 5, page * 5))}
    {pages > 1 && <nav className="members-pagination" aria-label={label}>
      <button type="button" className="app-secondary" disabled={page === 1} onClick={() => setSelected(page - 1)}>Назад</button>
      <span aria-live="polite">{page} / {pages}</span>
      <button type="button" className="app-secondary" disabled={page === pages} onClick={() => setSelected(page + 1)}>Далее</button>
    </nav>}
  </>
}
