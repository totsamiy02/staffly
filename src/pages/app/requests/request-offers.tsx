import PagedList from '../../../component/ui/paged-list.tsx'
import Skeleton from '../../../component/ui/skeleton.tsx'
import { RequestHeader } from './request-header-context.ts'
import { useContext, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { canAccess } from '../../../app/access/catalog.ts'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import type { WorkShift } from '../../../app/schedule/types.ts'
import { useMyUpcomingShifts } from '../../../app/schedule/queries.ts'
import { displayDate, shiftTimeRange, zonedDateAndTime } from '../../../app/schedule/date-utils.ts'
import RequestsWorkspace from './requests-workspace.tsx'
import { ShiftOfferForm, ShiftOffersPanel } from '../schedule/offers/shift-offers.tsx'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'

export default function RequestOffers({ organization }: { organization: OrganizationSummary }) {
  const mobile = !!useContext(RequestHeader)
  const [params, setParams] = useSearchParams(), [choosing, setChoosing] = useState(false), [shift, setShift] = useState<WorkShift | null>(null)
  const create = canAccess(organization, 'offers.transfer') || canAccess(organization, 'offers.swap')
  const upcoming = useMyUpcomingShifts(organization.id, choosing && create)
  function selectOffer(id: string | null) { setParams(current => { const next = new URLSearchParams(current); next.set('tab', 'offers'); if (id) next.set('offer', id); else next.delete('offer'); return next }) }
  return <RequestsWorkspace
    organization={organization}
    section="offers"
    actions={create && <button aria-label="Предложить смену" className="app-primary" onClick={() => setChoosing(true)}>Предложить смену</button>}
  >
    <div className="request-offers">
      <ShiftOffersPanel
        organization={organization}
        embedded
        scrollTabs={mobile}
        offerId={params.get('offer')}
        onOffer={selectOffer}
        onClose={() => selectOffer(null)}
      />
      {choosing && <AnimatedOverlay variant="modal" onClose={() => setChoosing(false)}>{close => <DocumentDialog className="request-form-dialog offer-picker-dialog" title="Какую смену предложить?" eyebrow="Заявки" onClose={close}>{upcoming.isLoading ? <Skeleton label="Загружаем ваши смены…" /> : upcoming.isError ? <div className="app-state"><p>Не удалось загрузить смены.</p><button className="app-secondary" onClick={() => void upcoming.refetch()}>Повторить</button></div> : <div className="request-offer-shift-picker"><PagedList label="Смены для предложения" items={upcoming.data?.shifts.filter(item => item.status === 'SCHEDULED' && new Date(item.scheduledStartAt) > new Date()) ?? []}>{rows => rows.map(item => <button key={item.id} className="app-secondary" onClick={() => { setChoosing(false); setShift(item) }}><strong>{displayDate(zonedDateAndTime(item.scheduledStartAt, organization.timezone).date)}</strong><span>{shiftTimeRange(item.scheduledStartAt, item.scheduledEndAt, organization.timezone)}</span><small>{item.positionName ?? 'Смена'}</small></button>)}</PagedList>{!upcoming.data?.shifts.some(item => item.status === 'SCHEDULED' && new Date(item.scheduledStartAt) > new Date()) && <p className="app-state">У вас пока нет будущих смен для передачи или обмена.</p>}</div>}</DocumentDialog>}</AnimatedOverlay>}
      {shift && <ShiftOfferForm organization={organization} shift={shift} onClose={() => setShift(null)} onCreated={selectOffer}/>}
    </div>
  </RequestsWorkspace>
}
