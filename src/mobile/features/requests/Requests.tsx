import { lazy, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { canAccess } from '../../../app/access/catalog'
import type { OrganizationSummary } from '../../../app/organizations/types'
import { requestSections, type RequestTab } from '../../../app/requests/navigation'
import RequestsRoute from '../../../pages/app/requests/requests-route'
import { RequestHeader } from '../../../pages/app/requests/request-header-context'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay'
import DocumentDialog from '../../../component/ui/modal/document-dialog'
import { AttachmentPdf } from '../../../pages/app/requests/request-attachments'
import '../../../component/ui/file-preview/file-preview.scss'
import './requests.css'

const PdfPreview = lazy(() => import('../../../component/ui/file-preview/pdf-preview'))

const Settings = lazy(() => import('../../../pages/app/requests/types/request-types-settings'))
type Props = { organization: OrganizationSummary; notify: (message: string) => void }

const glyphs = {
  mine: 'M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h4',
  incoming: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l4 2',
  history: 'M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5',
  staffing: 'M4 20v-2a6 6 0 0 1 12 0v2 M10 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M17 4q6 4 0 7 M18 14q4 1 3 6',
  vacations: 'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16',
  offers: 'M3 8h18l-4-4 M21 16H3l4 4',
}
function Glyph({ section }: { section: RequestTab }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={glyphs[section]} />
    </svg>
  )
}

function Header({
  organization,
  section,
  actions,
  toolbar,
}: {
  organization: OrganizationSummary
  section: RequestTab
  actions?: ReactNode
  toolbar?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const sections = requestSections(organization)
  const base = '/app/organizations/' + organization.id + '/requests'
  const point: Record<string, string> = organization.locationId ? { location: organization.locationId } : {}
  const title = sections.find((x) => x.id === section)?.label
  return (
    <>
      <header className="rq-heading">
        <div>
          <h1>Заявки</h1>
          <button
            className="rq-menu"
            aria-label="Разделы заявок"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {title}
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
        {actions && <div className="rq-create">{actions}</div>}
      </header>
      {toolbar}
      {open && (
        <AnimatedOverlay variant="modal" onClose={() => setOpen(false)}>
          {(close) => (
            <DocumentDialog title="Разделы заявок" eyebrow="" className="rq-sections" onClose={close}>
              <nav aria-label="Разделы заявок">
                {sections.map((item) => (
                  <Link
                    key={item.id}
                    aria-current={section === item.id ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    to={base + '?' + new URLSearchParams({ ...point, tab: item.id })}
                  >
                    <Glyph section={item.id} />
                    {item.label}
                    <span aria-hidden="true">{section === item.id ? '✓' : '›'}</span>
                  </Link>
                ))}
                {canAccess(organization, 'requestTypes.manage') && (
                  <Link
                    to={base + '/settings?' + new URLSearchParams({ ...point, tab: section })}
                    onClick={() => setOpen(false)}
                  >
                    <Glyph section="history" />
                    <div>
                      Настройки заявок<small>Типы заявок и отпуска</small>
                    </div>
                    <span aria-hidden="true">›</span>
                  </Link>
                )}
              </nav>
            </DocumentDialog>
          )}
        </AnimatedOverlay>
      )}
    </>
  )
}
export default function Requests({ organization, notify }: Props) {
  const location = useLocation()
  const navigate = useNavigate()
  if (location.pathname.endsWith('/settings'))
    return (
      <>
        <header className="rq-top">
          <button
            className="rq-back"
            aria-label="Назад"
            onClick={() =>
              navigate('/app/organizations/' + organization.id + '/requests' + location.search, {
                replace: true,
              })
            }
          >
            ‹
          </button>
          <h1>Настройки заявок</h1>
        </header>
        {canAccess(organization, 'requestTypes.manage') ? (
          <Settings mobile organization={organization} onError={notify} onMessage={notify} />
        ) : (
          <p>Нет доступа к настройкам заявок.</p>
        )}
      </>
    )
  if (!requestSections(organization).length) return <p>Нет доступа к заявкам этой точки.</p>
  return (
    <RequestHeader.Provider value={Header}>
      <AttachmentPdf.Provider value={PdfPreview}>
        <RequestsRoute organization={organization} />
      </AttachmentPdf.Provider>
    </RequestHeader.Provider>
  )
}
