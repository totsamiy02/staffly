import type { ReactNode } from 'react'
import './page-heading.scss'

export default function PageHeading({ title, count, description, actions, className = '', level = 1 }: { title: string; count?:number; description: string; actions?: ReactNode; className?: string; level?: 1 | 2 }) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return <header className={`workspace-page-heading ${className}`}><div><Heading>{title}{count!==undefined&&<span className="directory-count"> {count}</span>}</Heading><p>{description}</p></div>{actions && <div className="workspace-page-heading__actions">{actions}</div>}</header>
}
