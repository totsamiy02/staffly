import type { ReactNode } from 'react'

export function SystemFolderGroup({ children }: { children: ReactNode }) {
  return <section className="document-folder-group document-folder-group--system" aria-label="Системные папки">
    <h2>Системные папки <small>Создаются автоматически</small></h2>
    {children}
  </section>
}

type FolderContentProps = {
  title: ReactNode
  access: ReactNode
  count: ReactNode
}

export function FolderContent({ title, access, count }: FolderContentProps) {
  return <span className="document-system-folder__name">
    <strong>{title}</strong>
    {access}
    <small>{count}</small>
  </span>
}
