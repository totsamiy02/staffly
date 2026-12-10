import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { usePublishedContent, PublishedMarkdown } from '../../../features/public-content/content.tsx'
import { useLegalOperator } from '../legal-data.ts'
import './legal-document.scss'

export type LegalSection = { title: string; content: ReactNode; id: string }

type Props = {
  title: string
  description: string
  sections: LegalSection[]
  publication?: string
  bundledVersion?: string
  appendPublication?: boolean
  sidebar?: ReactNode
}

export function OperatorSummary() {
  const operator = useLegalOperator().data
  return <section className="legal-card">
    <h2>Оператор и контакты</h2>
    <p>{operator?.name ?? 'Реквизиты оператора ожидают публикации.'}</p>
    {operator?.privacyEmail && <p><a href={`mailto:${operator.privacyEmail}`}>{operator.privacyEmail}</a></p>}
    <p><Link to="/contacts">Контакты и реквизиты</Link></p>
  </section>
}

export default function LegalDocument({ title, description, sections, publication, bundledVersion, appendPublication, sidebar }: Props) {
  const { item } = usePublishedContent(publication ?? '', Boolean(publication))
  return <main className="legal-document">
    <div className="container legal-document__container">
      <nav className="legal-document__crumb" aria-label="Раздел сайта"><Link to="/">Главная</Link> / Документы Staffly</nav>
      <header className="legal-document__header">
        <h1>{item?.title ?? title}</h1>
        <p>{description}</p>
        {bundledVersion && <p>Версия {item ? `publish:${item.revision}` : bundledVersion}</p>}
        {item && <p>Действует с {new Date(item.effective_at).toLocaleDateString('ru-RU')}</p>}
      </header>
      <div className="legal-document__layout">
        <div className="legal-document__content legal-card">
          {item && !appendPublication ? <PublishedMarkdown preservedAnchors={sections.map(section => section.id)}>{item.body}</PublishedMarkdown> : sections.map(section => (
            <section id={section.id} key={section.id}>
              <h2>{section.title}</h2>
              {section.content}
            </section>
          ))}
          {item && appendPublication && <section><PublishedMarkdown>{item.body}</PublishedMarkdown></section>}
        </div>
        <aside className="legal-document__sidebar">
          {sections.length > 1 && !item && <nav className="legal-card" aria-label="На этой странице">
            <h2>На этой странице</h2>
            <ul>{sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ul>
          </nav>}
          {sidebar ?? <OperatorSummary />}
        </aside>
      </div>
    </div>
  </main>
}
