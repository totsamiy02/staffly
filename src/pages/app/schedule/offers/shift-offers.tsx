import Skeleton from '../../../../component/ui/skeleton.tsx'
import { openingHoursConfirmationFrom } from '../../../../shared/organization-display.ts'
import OpeningHoursWarning from '../../organizations/opening-hours-warning.tsx'
import PartialShiftForm from './partial-shift-form.tsx'
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts'
import ActionSurface from '../../../../component/ui/action-surface.tsx'
import AsyncPanel from '../../../../component/ui/async-panel.tsx'
import MemberProfileLink from '../../../../component/ui/member-profile-link.tsx'
import MemberAvatar from '../../../../component/ui/member-avatar.tsx'
import { canAccess } from '../../../../app/access/catalog.ts'
import { OfferShiftCard, OfferIcon } from './offer-shift-card.tsx'
import { useLayoutEffect, useRef, useState, type ReactNode, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../../app/auth/auth-context.tsx'
import { invalidateOrganizationWork } from '../../../../app/live-query.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import type { WorkShift } from '../../../../app/schedule/types.ts'
import { displayDate, shiftTimeRange, zonedDateAndTime } from '../../../../app/schedule/date-utils.ts'
import { useOffer, useOffers, useOfferCandidates, useOfferSettings, offerStatus, type ShiftOffer, type OfferShift, type OfferTab, type OfferMode } from '../../../../app/schedule/offers.ts'
import Select from '../../../../component/ui/select/select.tsx'
import SegmentedNav from '../../../../component/ui/segmented-nav/segmented-nav.tsx'
import { useToast } from '../../../../component/ui/toast/toast-context.ts'
import DocumentDialog from '../../../../component/ui/modal/document-dialog.tsx'
import AnimatedOverlay from '../../../../component/ui/modal/animated-overlay.tsx'
import EmployeePicker from '../../shared/employee-picker.tsx'
import './shift-offers.scss'

function ShiftComparison({ offer, ownMemberId }: { offer: ShiftOffer; ownMemberId?: string }) {
  if (!offer.target) return <OfferShiftCard shift={offer.source} locationName={offer.location.name} />
  const initiator = ownMemberId === offer.initiator.id
  const participant = initiator || ownMemberId === offer.recipient?.id
  return <div className="offer-comparison"><OfferShiftCard shift={initiator ? offer.source : offer.target} locationName={offer.location.name} label={participant ? "Вы отдаёте" : offer.recipient?.name} tone="out" /><span className="offer-comparison__arrow" aria-hidden="true">⇄</span><OfferShiftCard shift={initiator ? offer.target : offer.source} locationName={offer.location.name} label={participant ? "Вы получаете" : offer.initiator.name} tone="in" /></div>
}

export function ShiftOfferForm(props: { organization: OrganizationSummary; shift: WorkShift; onClose: () => void; onCreated: (id: string) => void }) {
  return new Date(props.shift.scheduledStartAt) <= new Date() ? <PartialShiftForm {...props} /> : <WholeShiftOfferForm {...props} />
}

function WholeShiftOfferForm({ organization, shift, onClose, onCreated }: { organization: OrganizationSummary; shift: WorkShift; onClose: () => void; onCreated: (id: string) => void }) {
  const query = useOfferCandidates(organization.id, shift.id)
  const { apiRequest } = useAuth()
  const cache = useQueryClient(), toast = useToast()
  const [kind, setKind] = useState<'TRANSFER' | 'SWAP'>(canAccess(organization,'offers.transfer')?'TRANSFER':'SWAP')
  const [audience, setAudience] = useState<'person' | 'all'>('all')
  const [recipientId, setRecipientId] = useState(''), [targetId, setTargetId] = useState(''), [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const safety = useFormSafety({ scope: 'shift-offer:' + shift.id, value: { kind, audience, recipientId, targetId, comment }, busy })
  const candidate = query.data?.candidates.find(c => c.id === recipientId)
  const target = candidate?.shifts.find(s => s.id === targetId)
  const settings = query.data
  const selectedMode = kind === 'TRANSFER' ? settings?.transferMode : settings?.swapMode
  const source: OfferShift = { id: shift.id, memberId: shift.memberId, locationId: organization.locationId!, startAt: shift.scheduledStartAt, endAt: shift.scheduledEndAt, timezone: organization.timezone, positionId: shift.positionId ?? null, positionName: shift.positionName ?? null, breakMinutes: shift.breakMinutes, description: shift.description }
  const unavailable = selectedMode === 'DISABLED' || !settings || (kind === 'TRANSFER' && audience === 'person' ? !candidate || !!candidate.transferReason : kind === 'SWAP' ? !target || !!target.reason : !settings.candidates.some(c => !c.transferReason))
  async function submit(event: FormEvent) {
    event.preventDefault(); if (unavailable || busy) return
    setBusy(true); setError('')
    try {
      const result = await apiRequest<{ offer: ShiftOffer }>(`/organizations/${organization.id}/schedule/offers`, { method: 'POST', body: { sourceShiftId: shift.id, kind, recipientMemberId: kind === 'SWAP' || audience === 'person' ? recipientId : null, targetShiftId: kind === 'SWAP' ? targetId : null, comment: comment.trim() || null } })
      await invalidateOrganizationWork(cache, organization.id)
      safety.markSaved()
      toast('Предложение отправлено', 'success'); onCreated(result.offer.id); onClose()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось отправить предложение.'); await invalidateOrganizationWork(cache, organization.id) }
    finally { setBusy(false) }
  }
  return <AnimatedOverlay variant="modal" className="shift-offer-overlay" onClose={onClose} dismissible={!busy}>{close => <DocumentDialog title="Передать или обменять" eyebrow="" className="shift-offer-dialog shift-offer-dialog--form" onClose={close} busy={busy}><form ref={safety.ref} className="shift-offer-form" onSubmit={event => void submit(event)}>
    <OfferShiftCard shift={source} locationName={organization.location?.name ?? 'Точка'} label={kind === 'SWAP' ? 'Вы отдаёте' : 'Ваша смена'} tone={kind === 'SWAP' ? 'out' : undefined} />
    {query.isLoading ? <Skeleton label="Подбираем коллег…" /> : query.isError ? <div className="app-state" role="alert">{query.error.message}<button type="button" className="app-secondary" onClick={() => void query.refetch()}>Повторить</button></div> : <>
      <div className="offer-operation"><SegmentedNav label="Передача или обмен"><button type="button" aria-pressed={kind === 'TRANSFER'} disabled={busy || !canAccess(organization,'offers.transfer')} onClick={() => { setKind('TRANSFER'); setTargetId('') }}><OfferIcon kind="send" />Передать смену</button><button type="button" aria-pressed={kind === 'SWAP'} disabled={busy || !canAccess(organization,'offers.swap')} onClick={() => setKind('SWAP')}><OfferIcon kind="swap" />Обменяться</button></SegmentedNav></div>
      {selectedMode === 'DISABLED' ? <p className="offer-note">{kind === 'TRANSFER' ? 'Передача смен' : 'Обмен сменами'} выключена владельцем.</p> : <>
        {kind === 'TRANSFER' && <div className="offer-field offer-audience"><span>Кому предложить</span><SegmentedNav label="Адресат предложения"><button type="button" aria-pressed={audience === 'person'} disabled={busy} onClick={() => setAudience('person')}><OfferIcon kind="person" />Коллеге</button><button type="button" aria-pressed={audience === 'all'} disabled={busy} onClick={() => setAudience('all')}><OfferIcon kind="people" />Всем в точке</button></SegmentedNav>{audience === 'all' && <small>Предложение увидят подходящие сотрудники этой точки.</small>}</div>}
        {(kind === 'SWAP' || audience === 'person') && <EmployeePicker label="Коллега" emptyLabel="Выберите коллегу" disabled={busy} value={recipientId} onChange={id => { setRecipientId(id); setTargetId('') }} members={(settings?.candidates ?? []).map(c => ({ id: c.id, displayName: c.name, email: c.email, avatarUrl: c.avatarUrl, disabledReason: kind === 'TRANSFER' ? c.transferReason : !c.shifts.some(s => !s.reason) ? 'Нет подходящих смен для обмена' : null }))} />}
        {kind === 'SWAP' && <label><span>Смена коллеги</span><Select required disabled={!candidate || busy} value={targetId} onChange={e => setTargetId(e.target.value)}><option value="">Выберите будущую смену</option>{candidate?.shifts.map(s => <option value={s.id} key={s.id} disabled={!!s.reason}>{displayDate(zonedDateAndTime(s.startAt, s.timezone).date)} · {shiftTimeRange(s.startAt, s.endAt, s.timezone)}{s.reason ? ' · недоступно' : ''}</option>)}</Select>{candidate && !candidate.shifts.some(s => !s.reason) && <small>Нет подходящих будущих смен для обмена.</small>}</label>}
        {target && <OfferShiftCard shift={target} locationName={organization.location?.name ?? 'Точка'} label="Вы получаете" tone="in" />}
        {target && !target.reason && <p className="offer-check">✓ Пересечений со сменами и отсутствиями нет</p>}
        {(target?.reason || kind === 'TRANSFER' && audience === 'person' && candidate?.transferReason) && <p className="form-inline-error" role="alert">{target?.reason ?? candidate?.transferReason}</p>}
        {kind === 'TRANSFER' && audience === 'all' && !settings?.candidates.some(c => !c.transferReason) && <p className="offer-note">В этой точке нет подходящих сотрудников для смены.</p>}
        <label><span>Комментарий <small>(необязательно)</small></span><textarea value={comment} disabled={busy} onChange={e => setComment(e.target.value)} maxLength={500} rows={3} placeholder="Например, не смогу выйти" /></label>
        <p className="offer-note">До завершения {kind === 'SWAP' ? 'обмена' : 'передачи'} смена остаётся за вами.{selectedMode === 'APPROVAL' && ' После согласия коллеги потребуется согласование администратора.'}</p>
      </>}
    </>}
    {error && <p className="form-inline-error" role="alert">{error}</p>}
    <footer><button type="button" className="app-secondary" disabled={busy} onClick={close}>Назад</button><button className="app-primary" disabled={unavailable || busy}>{busy ? 'Отправляем…' : kind === 'SWAP' ? 'Предложить обмен' : 'Предложить смену'}</button></footer>
  </form></DocumentDialog>}</AnimatedOverlay>
}

function OfferPersonRow({ person, label }: { person: ShiftOffer['initiator']; label: string }) {
  return <div className="offer-person"><MemberAvatar memberId={person.id} eager url={person.avatarUrl} name={person.name} className="offer-avatar" /><div><MemberProfileLink memberId={person.id}><strong>{person.name}</strong></MemberProfileLink><small>{label}</small></div></div>
}

function OfferCard({ offer, ownMemberId, detail = false, compact = false, busy, onOpen, onAction, shiftLink }: { offer: ShiftOffer; ownMemberId?: string; detail?: boolean; compact?: boolean; shiftLink?: ReactNode; busy?: boolean; onOpen?: () => void; onAction?: (action: string) => void }) {
  const mine = ownMemberId === offer.initiator.id
  const recipient = offer.acceptedBy ?? offer.recipient
  if (compact && !detail) return <ActionSurface className="request-offer-row" data-offer={offer.id} type="button" onClick={onOpen} aria-label={`${offer.initiator.name}, ${offer.kind === 'SWAP' ? 'обмен сменами' : 'передача смены'}, ${offerStatus[offer.status]}`}><span className="request-offer-row__person"><MemberAvatar memberId={offer.initiator.id} url={offer.initiator.avatarUrl} name={offer.initiator.name} className="app-avatar" /><span><strong>{offer.initiator.name}</strong><small>{mine ? 'Ваше предложение' : recipient ? `Для ${recipient.name}` : 'Для сотрудников точки'}</small></span></span><span className="request-offer-row__type"><span>{offer.kind === 'SWAP' ? 'Обмен сменами' : 'Передача смены'}</span><small>{offer.location.name}</small></span><span className="request-offer-row__period"><strong>{displayDate(zonedDateAndTime(offer.source.startAt, offer.source.timezone).date)}</strong><small>{shiftTimeRange(offer.source.startAt, offer.source.endAt, offer.source.timezone)}</small></span><span className={`offer-status offer-status--${offer.status.toLowerCase()}`}>{offerStatus[offer.status]}</span><time dateTime={offer.createdAt}>{new Date(offer.createdAt).toLocaleDateString('ru-RU')}</time></ActionSurface>
  return <article className={`shift-offer-card${detail ? ' shift-offer-card--detail' : ''}`}>
    <header className="shift-offer-card__heading"><span>{offer.partial ? 'Замена на остаток смены' : offer.kind === 'SWAP' ? 'Взаимный обмен' : offer.recipient ? 'Передача коллеге' : 'Доступная смена'}</span><span className={`offer-status offer-status--${offer.status.toLowerCase()}`}>{offerStatus[offer.status]}</span></header>
    {detail ? <ShiftComparison offer={offer} ownMemberId={ownMemberId} /> : <OfferShiftCard shift={offer.source} locationName={offer.location.name} />}
    {detail ? <>
      <div className="offer-participants"><OfferPersonRow person={offer.initiator} label={mine ? 'Вы предложили смену' : 'Инициатор предложения'} />{recipient && <OfferPersonRow person={recipient} label={offer.acceptedBy ? 'Согласие получено' : 'Получатель предложения'} />}</div>
      {offer.partial && <p className="offer-note">{offer.partial.prepared ? 'Уход первого сотрудника зафиксирован.' : 'Время ухода требует проверки руководителем.'}</p>}
      {offer.comment && <p className="offer-comment">{offer.comment}</p>}
      {offer.resolutionReason && <p className={`offer-note${offer.status === 'COMPLETED' ? ' offer-check' : ''}`}>{offer.resolutionReason}</p>}
      {offer.acceptanceReason && <p className="offer-note">{offer.acceptanceReason}</p>}
      {offer.status === 'PENDING' && <p className="offer-note">{offer.mode === 'APPROVAL' ? 'После согласия коллеги потребуется подтверждение администратора.' : 'Назначения изменятся после согласия коллеги.'}</p>}
      {offer.status === 'AWAITING_APPROVAL' && <p className="offer-note">Коллега согласился. До подтверждения администратора назначения остаются прежними.</p>}
      <div className="offer-details-meta"><time dateTime={offer.createdAt}>Отправлено {new Date(offer.createdAt).toLocaleString('ru-RU', { timeZone: offer.source.timezone })}</time>{offer.reviewedBy && <span>Решение: {offer.reviewedBy.name}</span>}{shiftLink}</div>
      {(offer.canCancel || offer.canReject || offer.canAccept || offer.canApprove) && <footer className="offer-detail-actions">
        {offer.canCancel && <button type="button" className="app-secondary" disabled={busy} onClick={() => onAction?.('cancel')}>Отменить предложение</button>}
        {offer.canReject && <button type="button" className="app-secondary" disabled={busy} onClick={() => onAction?.('reject')}>Отказаться</button>}
        {offer.canAccept && <button type="button" className="app-primary" disabled={busy} onClick={() => onAction?.('accept')}>{busy ? 'Проверяем…' : offer.kind === 'SWAP' ? 'Принять обмен' : 'Забрать смену'}</button>}
        {offer.canApprove && <><button type="button" className="app-secondary" disabled={busy} onClick={() => onAction?.('decline')}>Отклонить</button><button type="button" className="app-primary" disabled={busy} onClick={() => onAction?.('approve')}>{busy ? 'Проверяем…' : 'Подтвердить'}</button></>}
      </footer>}
    </> : <footer className="offer-list-actions"><OfferPersonRow person={offer.initiator} label={mine ? 'Ваше предложение' : offer.kind === 'SWAP' ? 'Предлагает обмен' : 'Предлагает смену'} /><button type="button" className="app-secondary" onClick={onOpen}>{offer.kind === 'SWAP' ? 'Посмотреть обмен' : 'Посмотреть'}</button></footer>}
  </article>
}

export function ShiftOffersPanel({ organization, offerId, onClose, onOffer, embedded = false, scrollTabs = false }: { scrollTabs?: boolean; organization: OrganizationSummary; offerId: string | null; onClose: () => void; onOffer: (id: string | null) => void; embedded?: boolean; tools?: ReactNode }) {
  const { apiRequest, locationId } = useAuth(), cache = useQueryClient()
  const [openingToken, setOpeningToken] = useState<string>()
  const [acceptOpening, setAcceptOpening] = useState(false)
  const [workloadWarning,setWorkloadWarning]=useState(false),[acknowledgeWorkload,setAcknowledgeWorkload]=useState(false)
  const [tab, setTab] = useState<OfferTab>('mine'), [page, setPage] = useState(1), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const list = useOffers(organization.id, tab, page), query = useOffer(organization.id, offerId)
  const ownMemberId = organization.viewerMemberId
  const offer = query.data?.offer
  const panel = useRef<HTMLElement>(null)
  const previousOffer = useRef<string | null>(null)
  const pages = list.data?.pagination.pages ?? 0
  useLayoutEffect(() => {
    if (!embedded) return
    if (offerId) {
      previousOffer.current = offerId
      panel.current?.querySelector<HTMLButtonElement>('.app-back')?.focus()
    } else if (previousOffer.current && !list.isLoading) {
      const row = panel.current?.querySelector<HTMLButtonElement>(
        `[data-offer="${CSS.escape(previousOffer.current)}"] .staffly-action-surface__open`
      )
      row?.focus({ preventScroll: true })
      row?.scrollIntoView({ block: 'nearest' })
      previousOffer.current = null
    }
  }, [embedded, offerId, list.isLoading])
  function changePage(next: number) {
    setPage(next)
    panel.current?.scrollIntoView({ block: 'start' })
  }
  const canManage = canAccess(organization,'offers.approve')
  async function action(value: string) {
    if (!offer || busy) return
    setBusy(true); setError('')
    try {
      if (value === 'repeat' && offer.partial) {
        const part = offer.partial
        const result = await apiRequest<{ offer: ShiftOffer }>('/organizations/' + organization.id + '/schedule/partial-offers', { method: 'POST', body: {
          sourceShiftId: offer.source.id, creationKey: crypto.randomUUID(), expectedUpdatedAt: part.sourceVersion,
          firstEndAt: part.firstEndAt, replacementStartAt: new Date(Math.max(Date.now(), +new Date(part.replacementStartAt))).toISOString(),
          firstBreakMinutes: part.firstBreakMinutes, replacementBreakMinutes: part.replacementBreakMinutes,
          reason: part.reason, recipientMemberId: null, direct: false,
        } })
        onOffer(result.offer.id)
        await invalidateOrganizationWork(cache, organization.id)
        return
      }
      const updated = await apiRequest<{ offer: ShiftOffer }>(`/organizations/${organization.id}/schedule/offers/${offer.id}/action`, { method: 'POST', body: { action: value, openingHoursConfirmation: acceptOpening ? openingToken : undefined, acknowledgeWorkload:value==='approve'&&acknowledgeWorkload } })
      cache.setQueryData(['shift-offer', organization.id, locationId, offer.id], updated); await invalidateOrganizationWork(cache, organization.id)

    } catch (failure) { setOpeningToken(openingHoursConfirmationFrom(failure));setAcceptOpening(false);if((failure as {code?:string}).code==='WORKLOAD_WARNING')setWorkloadWarning(true);setError(failure instanceof Error ? failure.message : 'Действие не выполнено.'); await invalidateOrganizationWork(cache, organization.id) }
    finally { setBusy(false) }
  }
  function selectOffer(id: string | null) { setOpeningToken(undefined);setAcceptOpening(false); setWorkloadWarning(false);setAcknowledgeWorkload(false);setError(''); onOffer(id) }
  const tabs = ([['mine', 'Мне'], ['available', 'Доступные'], ['sent', 'Отправленные'], ...(canManage ? [['approval', 'Согласование']] : [])] as Array<[OfferTab, string]>).map(([value, label]) => <button type="button" key={value} aria-pressed={tab === value} onClick={() => { setTab(value); setPage(1) }}>{label}{value !== 'sent' && !!list.data?.counts[value as keyof typeof list.data.counts] && <span className="offer-count">{list.data.counts[value as keyof typeof list.data.counts]}</span>}</button>)
  const content = (close: () => void) => {
    const shiftLink = offer && offer.status === 'COMPLETED' && <Link className="app-secondary offer-open-shift" onClick={close} to={`/app/organizations/${organization.id}/schedule?location=${offer.location.id}&month=${zonedDateAndTime(offer.source.startAt, offer.source.timezone).date.slice(0, 7)}&shift=${offer.partial?.replacementShiftId ?? (offer.target && offer.initiator.id === ownMemberId ? offer.target.id : offer.source.id)}`}>Открыть смену</Link>
    return <>
    {openingToken && <OpeningHoursWarning checked={acceptOpening} onChange={setAcceptOpening} />}
    {offerId ? <><button type="button" className="app-back" disabled={busy} onClick={() => selectOffer(null)}>Все предложения</button>{query.isLoading ? <Skeleton label="Загружаем предложение…" /> : offer ? <><OfferCard offer={offer} ownMemberId={ownMemberId} detail shiftLink={embedded && shiftLink} busy={busy} onAction={v => void action(v)} />{offer.partial?.prepared && canAccess(organization, 'schedule.actual') && canAccess(organization, 'schedule.edit') && ['CANCELLED', 'REJECTED', 'INVALID'].includes(offer.status) && <button className="app-secondary" disabled={busy} onClick={() => void action('repeat')}>Повторить поиск замены</button>}{!embedded && shiftLink}</> : <div className="app-state" role="alert">{query.error?.message ?? 'Предложение недоступно.'}<button className="app-secondary" onClick={() => void query.refetch()}>Повторить</button></div>}</> : <>
      {scrollTabs ? <nav className="rq-offer-tabs" aria-label="Разделы предложений">{tabs}</nav> : <SegmentedNav label="Разделы предложений">{tabs}</SegmentedNav>}
      {pages > 1 && <nav className="members-pagination" aria-label="Страницы предложений">
        <button type="button" className="app-secondary" disabled={list.isFetching || page <= 1} onClick={() => changePage(page - 1)}>Назад</button>
        <span aria-live="polite">{page} / {pages} · Всего: {list.data?.pagination.total}</span>
        <button type="button" className="app-secondary" disabled={list.isFetching || page >= pages} onClick={() => changePage(page + 1)}>Далее</button>
      </nav>}
      <AsyncPanel pending={list.isLoading} identity={`${tab}:${page}`} minHeight={300} label="Загружаем предложения…">{ list.isError ? <div className="app-state" role="alert">Не удалось загрузить предложения.<button className="app-secondary" onClick={() => void list.refetch()}>Повторить</button></div> : <><div className={`shift-offer-list${embedded ? ' shift-offer-list--rows' : ''}`}>{list.data?.offers.map(item => <OfferCard compact={embedded} key={item.id} offer={item} ownMemberId={ownMemberId} onOpen={() => selectOffer(item.id)} />)}</div>{!list.data?.offers.length && <div className="offer-empty"><span className="offer-empty__icon"><OfferIcon kind="calendar" /></span><strong>{tab === 'mine' ? 'Входящих предложений пока нет' : tab === 'available' ? 'Доступных смен пока нет' : tab === 'sent' ? 'Вы ещё не предлагали смены' : 'Нет предложений для согласования'}</strong><p>{tab === 'sent' ? 'Откройте свою будущую смену и выберите «Передать или обменять».' : 'Новые предложения появятся здесь.'}</p></div>}{list.data && list.data.pagination.pages > 1 && <nav className="shift-history__pagination" aria-label="Страницы предложений"><button disabled={page === 1 || list.isFetching} onClick={() => changePage(page - 1)}>Назад</button><span>{page} из {list.data.pagination.pages}</span><button disabled={page === list.data.pagination.pages || list.isFetching} onClick={() => changePage(page + 1)}>Далее</button></nav>}</>}</AsyncPanel>
    </>}
    {workloadWarning&&offer?.canApprove&&<label className="planning-checkbox"><input type="checkbox" checked={acknowledgeWorkload} onChange={e=>setAcknowledgeWorkload(e.target.checked)}/><span>Подтверждаю назначение с превышением месячной нормы</span></label>}{error && <p className="form-inline-error" role="alert">{error}</p>}{busy && <p role="status" className="offer-note">Сохраняем и проверяем расписание…</p>}
  </>
  }
  if (embedded) return <section ref={panel} className="shift-offers-page">{content(() => onOffer(null))}</section>
  return <AnimatedOverlay variant="modal" className="shift-offer-overlay" onClose={onClose} dismissible={!busy}>{close => <DocumentDialog key={`${offerId ?? 'list'}:${offer?.status ?? 'loading'}`} title={offerId ? offer?.kind === 'SWAP' ? 'Предложение обмена' : 'Предложение смены' : 'Предложения смен'} eyebrow="" className={`shift-offer-dialog${!offerId ? ' shift-offer-dialog--list' : ''}`} busy={busy} onClose={close}>{content(close)}
  </DocumentDialog>}</AnimatedOverlay>
}

export function ShiftOfferSettings({ organization }: { organization: OrganizationSummary }) {
  const query = useOfferSettings(organization.id), { apiRequest } = useAuth(), cache = useQueryClient(), toast = useToast()
  const [transfer, setTransfer] = useState<OfferMode | null>(null), [swap, setSwap] = useState<OfferMode | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useFormSafety({ scope: 'offer-settings:' + organization.id + ':' + organization.locationId, value: { transfer, swap }, busy, dirty: transfer !== null && transfer !== query.data?.transferMode || swap !== null && swap !== query.data?.swapMode, onDiscard: () => { setTransfer(null); setSwap(null) } })
  const modeOptions = <><option value="DISABLED">Выключено</option><option value="AUTO">Автоматически</option><option value="APPROVAL">С согласованием</option></>
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await apiRequest(`/organizations/${organization.id}/schedule/offer-settings`, { method: 'PUT', body: { transferMode: transfer ?? query.data?.transferMode, swapMode: swap ?? query.data?.swapMode } }); await invalidateOrganizationWork(cache, organization.id); setTransfer(null); setSwap(null); toast('Настройки передачи и обмена сохранены', 'success') }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось сохранить.') }
    finally { setBusy(false) }
  }
  return <section className="shift-offer-settings"><h3>Передача и обмен сменами</h3><p>Сотрудники могут предложить свою будущую смену коллегам в той же точке. Передача и обмен настраиваются отдельно для всей организации.</p>{query.isLoading ? <Skeleton label="Загружаем данные…" /> : query.isError ? <div className="app-state">Не удалось загрузить настройки.<button onClick={() => void query.refetch()}>Повторить</button></div> : <form onSubmit={e => void submit(e)}><div className="shift-offer-settings__fields"><label><span>Передача смены</span><Select value={transfer ?? query.data?.transferMode ?? 'DISABLED'} disabled={busy} onChange={e => setTransfer(e.target.value as OfferMode)}>{modeOptions}</Select></label><label><span>Обмен сменами</span><Select value={swap ?? query.data?.swapMode ?? 'DISABLED'} disabled={busy} onChange={e => setSwap(e.target.value as OfferMode)}>{modeOptions}</Select></label></div><p className="offer-note">«С согласованием»: после согласия коллеги решение принимает владелец или администратор точки, не участвующий в операции. При изменении режима незавершённые предложения этого вида закроются.</p>{error && <p className="form-inline-error" role="alert">{error}</p>}<button className="app-primary" disabled={busy || transfer === null && swap === null}>{busy ? 'Сохраняем…' : 'Сохранить режимы'}</button></form>}</section>
}
