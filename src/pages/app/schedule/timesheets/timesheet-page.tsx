import ScheduleSkeleton from '../shared/schedule-skeleton.tsx'
import HelpTip from '../../../../component/ui/help-tip/help-tip.tsx'
import MonthPicker from '../../../../component/ui/month-picker/month-picker.tsx';
import Skeleton from '../../../../component/ui/skeleton.tsx'
import { WorkTimeRulesButton } from '../time/work-time-totals.tsx';
import MemberReview from './member-review.tsx'
import SegmentedNav from '../../../../component/ui/segmented-nav/segmented-nav.tsx'
import Select from '../../../../component/ui/select/select.tsx'
import TimesheetDisclosure, { TimesheetFileIcon } from './timesheet-disclosure.tsx';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../../app/auth/auth-context.tsx';
import { canAccess } from '../../../../app/access/catalog.ts';
import { useTimesheet } from '../../../../app/schedule/timesheets/queries.ts';
import { absenceNames, attendanceNames } from '../../../../app/schedule/timesheets/types.ts';
import { useSubscription } from '../../../../app/subscriptions/context.ts';
import { monthKeyInZone, formatDuration, confirmedDuration } from '../../../../app/schedule/date-utils.ts';
import { invalidateOrganizationWork } from '../../../../app/live-query.ts';
import { useFormSafety } from '../../../../app/forms/use-form-safety.ts';

import type { OrganizationSummary } from '../../../../app/organizations/types.ts';
import AnimatedOverlay from '../../../../component/ui/modal/animated-overlay.tsx';
import DocumentDialog from '../../../../component/ui/modal/document-dialog.tsx';
import RequestErrorMessage, { RequestErrorState } from '../../../../component/ui/request-error-message.tsx';
import OperationStatus, { type OperationState } from '../../../../component/ui/operation-status.tsx';
import ScheduleSectionHeader from '../shared/schedule-section-header.tsx';
import TimesheetReports from './timesheet-reports.tsx';
import './timesheet.scss';
const statuses: Record<string, string> = { OPEN: 'Сверка', CLOSED: 'Зафиксирован' };
const eventNames: Record<string, string> = { SUBMIT: 'Передан на проверку', RETURN: 'Возвращён в работу', CLOSE: 'Версия зафиксирована', REOPEN: 'Открыт повторно', CONFIRM: 'Факт подтверждён по плану', CORRECTION: 'Исправление', LATE_ABSENCE: 'Позднее изменение отсутствия', REVIEW_REMOVED: 'Открыт для сверки' };
type Action = 'CLOSE' | 'REOPEN' | 'CONFIRM';
export default function TimesheetPage({ organization, mobile=false }: {
  mobile?: boolean;
  organization: OrganizationSummary;
}) {
  const [params, setParams] = useSearchParams();
  const currentMonth = monthKeyInZone(new Date(), organization.location?.timezone ?? organization.timezone);
  const selectedMonth = params.get('month');
  const month = selectedMonth && /^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/.test(selectedMonth) ? selectedMonth : currentMonth;
  const subscription = useSubscription();
  const available = subscription.available('timesheets');
  const permitted = canAccess(organization, 'timesheets.view');
  const [historyPage, setHistoryPage] = useState(1);
  const query = useTimesheet(organization.id, month, permitted && available && !subscription.pending && !subscription.error, historyPage);
  const { apiRequest, downloadFile } = useAuth(), client = useQueryClient();
  const [tab,setTab] = useState('Сверка');
  const [confirmation,setConfirmation] = useState<{id:string; next:()=>void; token:string} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reasonAction, setReasonAction] = useState<Action | null>(null);
  const [operation, setOperation] = useState<OperationState | null>(null);
  const data = query.data, period = data?.period, status = period?.status ?? 'OPEN';
  const pendingMembers = data?.snapshot.members.filter(m => m.unconfirmedShifts).length ?? 0;
  const base = `/organizations/${organization.id}/schedule/timesheets/${month}`;
  async function act(action: Action, reason?: string, memberId?: string, token?: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<{ version: number }>(base + '/action', {
        method: 'POST',
        body: { action, revision: period?.revision ?? 0, snapshotToken: token ?? data?.snapshotToken, reason, memberId },
      });
      setHistoryPage(1);
      await invalidateOrganizationWork(client, organization.id);
      return result;
    }
    catch (failure) {
      setError(failure);
      // A lost response may mean the transition committed: read the state before
      // the user decides whether another action is still necessary.
      const refreshed = await query.refetch();
      const target = action === 'CLOSE' ? 'CLOSED' : 'OPEN';
      if (refreshed.data?.period?.revision === (period?.revision ?? 0) + 1
        && refreshed.data.period.status === target
        && refreshed.data.events.some(event => event.kind === action && event.actorMemberId === organization.viewerMemberId &&
          (!memberId || (event.changes as {after?:{member_id?:string}} | null)?.after?.member_id===memberId))) {
        setError(null);
        return { version: refreshed.data.period.version };
      }
      return false;
    }
    finally {
      setBusy(false);
    }
  }
  async function download(version: number) {
    setOperation({ phase: 'downloading', message: `Закрытый табель · версия ${version}` });
    try {
      await downloadFile(`${base}/versions/${version}/content`, `Staffly-${month}-v${version}.xlsx`);
      setOperation({ phase: 'completed', message: mobile ? 'Файл сохранён.' : 'Файл передан браузеру.' });
    }
    catch (failure) {
      setOperation({ phase: 'failed', message: failure instanceof Error ? failure.message : 'Не удалось скачать табель.' });
    }
  }
  async function fixAndDownload() {
    const result = await act('CLOSE');
    if (result) { setTab('История'); await download(result.version); }
  }
  function changeMonth(value: string) {
    setHistoryPage(1);
    setError(null);
    setOperation(null);
    setReasonAction(null);
    setConfirmation(null);
    setParams(current => { const next = new URLSearchParams(current); next.set('month', value); return next; });
  }
  if (subscription.pending) return <Skeleton label="Проверяем доступ…" variant="page" className="route-loading" />;
  if (subscription.error) return <RequestErrorState error={subscription.error} onRetry={() => subscription.refresh?.()} />;
  const tariffRejected = !query.isFetching && (query.error as { code?: string } | null)?.code === 'SUBSCRIPTION_FEATURE_REQUIRED';
  const reportsPermitted = canAccess(organization, 'reports.preview');
  if ((!available || !permitted || tariffRejected) && reportsPermitted && subscription.available('reports')) {
    return <section className="schedule-page timesheet-page">
      <ScheduleSectionHeader organization={organization} title="Табель и отчёты" description="Проверьте часы и отсутствия в предпросмотре перед выгрузкой Excel" />
      <TimesheetReports mobile={mobile} organization={organization} month={month} />
    </section>;
  }
  if (!available || tariffRejected) {
    return <Navigate replace to={`/app/organizations/${organization.id}/schedule${organization.locationId ? `?location=${organization.locationId}` : ''}`} />;
  }
  return <section className="schedule-page timesheet-page">
    <ScheduleSectionHeader organization={organization} title="Табель рабочего времени" description="Сверьте часы и отсутствия, зафиксируйте версию и скачайте Excel для бухгалтерии" />
    {!permitted ? <div className="app-state">Для просмотра табеля требуется разрешение.</div> : <>
      <div className="timesheet-toolbar">
        <div className="timesheet-month">
          <MonthPicker label="Месяц табеля" value={month} currentMonth={currentMonth}
            min="2000-01" max="2199-12" disabled={busy} onChange={changeMonth} />
        </div>
        <HelpTip label="Точка и часовой пояс табеля">
          {data?.snapshot.location ?? organization.location?.name} · {data?.snapshot.timezone ?? organization.timezone}
        </HelpTip>
        <div className="sheet-tools">
          <WorkTimeRulesButton />
          {reportsPermitted && <TimesheetReports mobile={mobile} key={month} organization={organization} month={month} compact />}
        </div>
      </div>
      {query.isPending ? <ScheduleSkeleton view="sheet" /> : query.isError ? <>
          <RequestErrorState error={query.error} onRetry={() => void query.refetch()} />

        </> : data && <>
          <div className="sheet-heading">
            <SegmentedNav label="Разделы табеля">
              {['Сверка','История','Выгрузка'].map(name=><button type="button" key={name}
                disabled={busy} className={tab===name?'active':''} aria-pressed={tab===name} onClick={()=>setTab(name)}>{name}</button>)}
            </SegmentedNav>
            {tab==='Сверка' && status==='OPEN' && pendingMembers > 0 &&
              <span>Осталось сверить сотрудников · {pendingMembers}</span>}
          </div>
          {(tab==='Выгрузка'||status==='CLOSED'||(tab==='Сверка'&&!!period?.version))&&<>
          <section className="timesheet-status" data-compact={tab==='История'} aria-label="Состояние табеля">
            <div>
              {tab!=='История'&&<span className={`timesheet-badge timesheet-badge--${status.toLowerCase()}`}>
                {statuses[status]}
              </span>}
              <h2>
                {status === 'CLOSED' ? `Зафиксирована версия ${period!.version}` : period?.version ? 'Исправление ранее закрытого периода' : 'Сверка перед выгрузкой'}
              </h2>
              {tab!=='История'&&<p>
                {status === 'CLOSED'
                  ? 'Excel содержит сохранённые часы и отсутствия. Для изменений откройте период повторно.'
                  : 'Проверьте часы и отсутствия. Фиксация сохранит версию и закроет период для изменений.'}
              </p>}
              {status === 'CLOSED' && (data.snapshot.closure || data.snapshot.approval) && <p>
                Зафиксировал: {data.snapshot.closure?.name ?? data.snapshot.approval?.reviewerName}
              </p>}
            </div>
            <div className="timesheet-actions">
              {status === 'OPEN' && (tab==='Выгрузка' || data.snapshot.members.length>0) && data.capabilities.close && <button
                type="button"
                className="app-primary"
                disabled={busy || operation?.phase === 'downloading' || !!data.snapshot.issues.length}
                onClick={() => void fixAndDownload()}
              >{busy ? 'Фиксируем…' : 'Зафиксировать и скачать Excel'}</button>}
              {status === 'CLOSED' && data.capabilities.export && !!period?.version && <button
                type="button"
                className="app-primary"
                disabled={busy || operation?.phase === 'downloading'}
                onClick={() => void download(period.version)}
              >Скачать Excel · v{period.version}</button>}
              {status === 'CLOSED' && data.capabilities.reopen && <button type="button" className="app-secondary" disabled={busy} onClick={() => setReasonAction('REOPEN')}>Открыть для исправления</button>}
            </div>
          </section>

          </>}
          {data.changedSinceClose && <p className="timesheet-notice" role="status">После закрытия данные изменились. Сохранённая версия не изменена; требуется проверка и новая версия табеля.</p>}
          {error != null && <p role="alert" className="form-inline-error">
            <RequestErrorMessage error={error} />
          </p>}
          <OperationStatus state={operation} />
          {tab==='Выгрузка'&&<>
          <div className="timesheet-metrics">
            <article>
              <span>Сотрудников</span>
              <strong>
                {data.snapshot.members.length}
              </strong>
            </article>
            <article>
              <span>План</span>
              <strong>
                {formatDuration(data.snapshot.members.reduce((sum, item) => sum + item.plannedMinutes, 0))}
              </strong>
            </article>
            <article>
              <span>Подтверждённый факт</span>
              <strong>
                {confirmedDuration(data.snapshot.members.reduce((sum, item) => sum + item.actualMinutes, 0), data.snapshot.members.reduce((sum, item) => sum + (item.confirmedShifts ?? item.workedShifts + item.noShows), 0))}
              </strong>
            </article>
            <article>
              <span>Без подтверждения</span>
              <strong>
                {data.snapshot.members.reduce((sum, item) => sum + (item.unconfirmedShifts ?? 0), 0)}
              </strong>
            </article>
          </div>
          </>}
          {status!=='CLOSED'&&tab!=='История'&&(data.snapshot.issues.length>0 || data.snapshot.shifts.length>0)&&<div className="sheet-checks">
            {!data.snapshot.issues.length ? <strong>Готов к фиксации</strong> :
              <strong>Замечаний: {data.snapshot.issues.length}</strong>}
            {data.snapshot.issues.filter(issue=>!issue.shiftId && !issue.requestId).map((issue,i)=><span key={i}>{issue.message}</span>)}
            {data.snapshot.issues.some(issue=>issue.requestId)&&<div className="sheet-note">
              На закрытие влияют нерешённые заявки. <Link to={`/app/organizations/${organization.id}/requests?tab=incoming&location=${organization.locationId}`}>Открыть входящие</Link>
            </div>}
            {tab==='Выгрузка'&&data.snapshot.issues.length>0&&<button className="app-secondary" onClick={()=>setTab('Сверка')}>Вернуться к сверке</button>}
          </div>}
          {tab==='Сверка'&&<MemberReview onReady={()=>setTab('Выгрузка')} key={organization.id+':'+organization.locationId+':'+month} data={data} busy={busy} organization={organization}
            onConfirm={(id,next)=>{
              if(period?.version){setConfirmation({id,next,token:data.snapshotToken});setReasonAction('CONFIRM')}
              else void act('CONFIRM',undefined,id).then(result=>{if(result)next()})
            }}/>}
          {tab==='История'&&<div className="period-archive">
          <div className="archive-heading">
            <h2>Закрытые версии</h2>
            <HelpTip label="Об архиве Excel">Каждая версия хранит данные на момент закрытия. Оперативные отчёты в архив не входят.</HelpTip>
            <div className="timesheet-month">
              <Select value={month} aria-label="Месяц архива" onChange={event=>changeMonth(event.target.value)}>
                {[...new Set([month,...data.archivedMonths])].map(value=><option key={value} value={value}>{new Date(value+'-01T12:00Z').toLocaleDateString('ru',{month:'long',year:'numeric',timeZone:'UTC'})}</option>)}
              </Select>
            </div>
          </div>
          {!data.versions.length&&<p className="timesheet-empty">За этот месяц нет закрытых версий.</p>}
          {!!data.versions.length && <section className="timesheet-versions" aria-label="Закрытые версии">
            <div className="timesheet-version-list">
              {data.versions.map(version => <article className="timesheet-version" key={version.version}>
                <span className="timesheet-file-icon"><TimesheetFileIcon /></span>
                <div className="timesheet-version__identity">
                  <div><strong>Версия {version.version}</strong><span className="timesheet-version__state">{version.version === period?.version ? status === 'CLOSED' ? 'Текущая' : 'На исправлении' : 'Предыдущая'}</span></div>
                  <small>{new Date(version.closedAt).toLocaleString('ru-RU', { timeZone: data.snapshot.timezone, dateStyle: 'medium', timeStyle: 'short' })} · Excel</small>
                </div>
                {data.capabilities.export && (status !== 'CLOSED' || version.version !== period?.version) && <button type="button" className="app-secondary" disabled={operation?.phase === 'downloading'} onClick={() => void download(version.version)}>
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M10 3v9m-4-4 4 4 4-4M4 13v4h12v-4" /></svg>Скачать Excel
                </button>}
              </article>)}
            </div>
          </section>}
          <section className="timesheet-history" aria-label="История периода">
            <h2>История периода</h2>
            {data.events.length ? <ol className="timesheet-event-list">{data.events.map(event => <li className="timesheet-event" key={event.id}>
              <span className="timesheet-event__mark" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d={event.kind === 'CLOSE' ? 'm5 10 3 3 7-7' : event.kind === 'REOPEN' || event.kind === 'RETURN' ? 'M4 8a6 6 0 1 1 0 5M4 4v4h4' : 'm5 14 1-4 7-7 3 3-7 7-4 1Z'} /></svg></span>
              <article>
                <header><strong>{eventNames[event.kind] ?? event.kind}</strong><time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString('ru-RU', { timeZone: data.snapshot.timezone, dateStyle: 'medium', timeStyle: 'short' })}</time></header>
                <span className="timesheet-event__actor">{event.actorName}</span>
                {event.reason && !(event.kind==='CLOSE' && event.reason==='Версия табеля зафиксирована')
                  && !(event.kind==='CONFIRM' && event.reason==='Подтверждено по плану') && <p>{event.reason}</p>}
                {event.changes != null && <TimesheetDisclosure title="Посмотреть изменения" compact><ChangeDetails changes={event.changes} timezone={data.snapshot.timezone} /></TimesheetDisclosure>}
              </article>
            </li>)}</ol> : <p className="timesheet-empty">Действий с периодом пока нет.</p>}
            {data.historyPagination?.pages > 1 && <nav className="timesheet-pagination" aria-label="Страницы истории табеля">
              <button type="button" className="app-secondary" disabled={busy || historyPage <= 1} onClick={() => setHistoryPage(page => page - 1)}>Более новые события</button>
              <span>{historyPage} / {data.historyPagination.pages}</span>
              <button type="button" className="app-secondary" disabled={busy || historyPage >= data.historyPagination.pages} onClick={() => setHistoryPage(page => page + 1)}>Более ранние события</button>
            </nav>}
          </section>
          </div>}
          {reasonAction && <ReasonDialog key={`${month}:${reasonAction}`} action={reasonAction} busy={busy} error={error} onClose={() => { setReasonAction(null); setConfirmation(null); setError(null); }} onSubmit={async reason => {
            const result=await act(reasonAction,reason,confirmation?.id,confirmation?.token)
            if(result && reasonAction==='CONFIRM')confirmation?.next()
            if(result && reasonAction==='REOPEN')setTab('Сверка')
            return Boolean(result)
          }} />}
        </>}
    </>}

  </section>;
}
function ReasonDialog({ action, busy, error, onClose, onSubmit }: {
  action: Action;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState('');
  const safety = useFormSafety({ scope: 'timesheet-reason', value: { reason }, busy });
  const title = action === 'REOPEN' ? 'Открыть табель для исправления' : 'Подтвердить факт по плану';
  async function submit(event: FormEvent) {
    event.preventDefault(); if (await onSubmit(reason)) {
      safety.markSaved();
      onClose();
    }
  }
  return <AnimatedOverlay variant="modal" dismissible={!busy} beforeClose={safety.confirmClose} onClose={onClose}>
    {close => <DocumentDialog title={title} eyebrow="Табель" busy={busy} onClose={close}>
      <form className="timesheet-reason-form" onSubmit={event => void submit(event)}>
        <label>
          <span>Причина</span>
          <textarea required minLength={3} maxLength={1000} rows={4} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} />
        </label>
        {error != null && <p role="alert">
          <RequestErrorMessage error={error} />
        </p>}<footer>
          <button type="button" className="app-secondary" disabled={busy} onClick={close}>Отмена</button>
          <button className="app-primary" disabled={busy || reason.trim().length < 3}>
            {busy ? 'Сохраняем…' : title}
          </button>
        </footer>
      </form>
    </DocumentDialog>}
  </AnimatedOverlay>;
}
function ChangeDetails({ changes, timezone }: {
  changes: unknown;
  timezone: string;
}) {
  const value = changes as {
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
  };
  const labels: Record<string, string> = { scheduled_start_at: 'План: начало', scheduled_end_at: 'План: конец', actual_start_at: 'Факт: начало', actual_end_at: 'Факт: конец', attendance: 'Явка', start_date: 'Отсутствие: начало', end_date: 'Отсутствие: конец', type: 'Вид отсутствия', cancelled_at: 'Отменено', member_id: 'Сотрудник', location_id: 'Точка', break_minutes: 'Перерыв по плану', actual_break_minutes: 'Перерыв по факту', description: 'Комментарий', status: 'Статус', comment: 'Комментарий отсутствия' };
  function format(value: unknown) {
    if (value == null) return 'Не указано';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
      return new Date(value).toLocaleString('ru-RU', { timeZone: value.length > 10 ? timezone : 'UTC', dateStyle: 'medium', ...(value.length > 10 ? { timeStyle: 'short' as const } : {}) });
    }
    const text = String(value);
    const stateNames: Record<string, string> = {
      SCHEDULED: 'Назначена',
      CANCELLED: 'Отменена',
      OPEN: 'Сверка',
      REVIEW: 'На проверке',
      CLOSED: 'Зафиксирован',
    };
    return attendanceNames[text] ?? absenceNames[text] ?? stateNames[text] ?? text;
  }
  return <dl className="timesheet-changes">
    {Object.entries(labels).filter(([key]) => JSON.stringify(value.before?.[key]) !== JSON.stringify(value.after?.[key])).map(([key, label]) => <div key={key}>
      <dt>
        {label}
      </dt>
      <dd>
        <span><small>Было</small>{format(value.before?.[key])}</span><span><small>Стало</small>{format(value.after?.[key])}</span>
      </dd>
    </div>)}
  </dl>;
}
