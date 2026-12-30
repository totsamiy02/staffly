import PageHeading from '../../../component/ui/page-heading/page-heading.tsx'
import { createContext, useContext, type ComponentType, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { requestSections, type RequestTab } from '../../../app/requests/navigation.ts'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import SegmentedNav from '../../../component/ui/segmented-nav/segmented-nav.tsx'

export const RequestHeader = createContext<ComponentType<{organization:OrganizationSummary; section:RequestTab; actions?:ReactNode; toolbar?:ReactNode}> | null>(null)

const descriptions: Record<RequestTab, string> = {
  mine: 'Ваши обращения и их статусы.', incoming: 'Заявки, ожидающие решения.', history: 'Решённые и отменённые обращения.', staffing: 'Открытые смены в других точках.', vacations: 'Планирование отпусков и пожелания команды.', offers: 'Предложите будущую смену коллеге или обменяйтесь сменами.',
}
export default function RequestsWorkspace({ organization, section, actions, toolbar, children }: { organization: OrganizationSummary; section: RequestTab; actions?: ReactNode; toolbar?: ReactNode; children: ReactNode }) {
  const [params] = useSearchParams(), sections = requestSections(organization)
  const location = params.get('location') ?? organization.locationId
  const Header = useContext(RequestHeader)
  if (Header) return <section className="requests-page requests-redesign requests-workspace">
    <Header organization={organization} section={section} actions={actions} toolbar={toolbar}/>
    {children}
  </section>
  return <section className="requests-page requests-redesign requests-workspace"><PageHeading title="Заявки" description={descriptions[section]} actions={actions}/>
    <div className="requests-navigation">
      <SegmentedNav label="Разделы заявок">{sections.map(item => <Link key={item.id} className={item.id === section ? 'active' : ''} aria-current={item.id === section ? 'page' : undefined} to={`/app/organizations/${organization.id}/requests?${new URLSearchParams({ tab: item.id, ...(location ? { location } : {}) })}`}>{item.label}</Link>)}</SegmentedNav>
      {toolbar}
    </div>
    {children}
  </section>
}
