import Skeleton from '../../../component/ui/skeleton.tsx'
import MemberProfileLink from '../../../component/ui/member-profile-link.tsx'
import FormDraftNotice from '../../../component/ui/form-draft-notice.tsx'
import MemberAvatar from '../../../component/ui/member-avatar.tsx'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import type { EventFormInput, StaffEvent } from '../../../app/events/types.ts'
import DatePicker, { TimeInput } from '../../../component/ui/date-picker/date-picker.tsx'
import Select from '../../../component/ui/select/select.tsx'
import SegmentedNav from '../../../component/ui/segmented-nav/segmented-nav.tsx'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import { EventIcon } from './event-elements.tsx'
import { eventTimezoneLabel } from '../../../app/events/format.ts'
import { useEventEditor } from './use-event-editor.ts'
export default function EventForm({ organization, event, onClose, onSaved }: { organization: OrganizationSummary; event?: StaffEvent; onClose: () => void; onSaved: (event: StaffEvent) => void }) {
  const { formId, locationAccent, form, setForm, withEnd, setWithEnd, memberSearch, setMemberSearch, error, locations, actions, roles, sharedAllowed, points, members, timezone, candidates, preview, keepsSnapshot, safety, field, togglePoint, changeScope, submit } = useEventEditor(organization,event,onSaved)
  return <AnimatedOverlay variant="modal" onClose={onClose} beforeClose={safety.confirmClose} dismissible={!actions.save.isPending}>{close => <DocumentDialog title={event ? 'Редактировать событие' : 'Новое событие'} eyebrow="События" onClose={close} busy={actions.save.isPending} className="event-form-dialog" scrollBody footer={<footer className="dialog-form-actions"><button type="button" className="app-secondary" disabled={actions.save.isPending} onClick={close}>Закрыть</button><button type="submit" form={formId} aria-label={!event && !actions.save.isPending ? 'Опубликовать событие' : undefined} className="app-primary" disabled={actions.save.isPending || members.isFetching || members.isError || locations.isError}>{actions.save.isPending ? 'Сохраняем…' : event ? 'Сохранить изменения' : 'Опубликовать'}</button></footer>}>
    <FormDraftNotice form={safety} />
    <form id={formId} className="event-form" onSubmit={action => void submit(action)}>
      <label><span>Название <small>*</small></span><input name="title" autoFocus required maxLength={160} value={form.title} onChange={action => field('title', action.target.value)} placeholder="Например, месячная планёрка" /></label>
      <label><span>Описание и повестка</span><textarea name="description" rows={3} maxLength={4000} value={form.description} onChange={action => field('description', action.target.value)} placeholder="Что запланировано и как подготовиться" /></label>
      <section className="event-form-dates" aria-label="Дата и время события"><div className="event-form-section-heading"><h3>Дата и время</h3><label className="event-check"><input type="checkbox" name="withEnd" checked={withEnd} onChange={action => { setWithEnd(action.target.checked); if (action.target.checked && !form.endDate) setForm(previous => ({ ...previous, endDate: previous.startDate, endTime: '' })) }} /><span>Указать окончание</span></label></div>
      <div className="event-form-grid"><label><span>Дата начала <small>*</small></span><DatePicker required value={form.startDate} onChange={action => field('startDate', action.target.value)} /></label><label><span>Время начала <small>*</small></span><TimeInput required value={form.startTime} onChange={action => field('startTime', action.target.value)} /></label></div>
      <p className="event-timezone"><EventIcon kind="clock" />Часовой пояс: <strong>{eventTimezoneLabel(timezone)}</strong></p>
      {withEnd && <div className="event-form-grid"><label><span>Дата окончания <small>*</small></span><DatePicker required min={form.startDate} value={form.endDate ?? ''} onChange={action => field('endDate', action.target.value)} /></label><label><span>Время окончания <small>*</small></span><TimeInput required value={form.endTime ?? ''} onChange={action => field('endTime', action.target.value)} /></label></div>}
      </section>
      <div className="event-form-grid"><label><span>Тип события</span><input name="typeLabel" maxLength={80} value={form.typeLabel} onChange={action => field('typeLabel', action.target.value)} placeholder="Планёрка, проверка, обучение…" /></label><label><span>Место</span><input name="place" maxLength={300} value={form.place} onChange={action => field('place', action.target.value)} placeholder="Например, переговорная" /></label></div>
      <label><span>Ссылка на встречу</span><input name="meetingUrl" type="url" maxLength={2048} value={form.meetingUrl} onChange={action => field('meetingUrl', action.target.value)} placeholder="https://…" /></label>
      <label className="event-form-check"><input type="checkbox" name="important" checked={form.important ?? false} onChange={action => field('important', action.target.checked)} /><span>Важное событие<small>Письмо подписанным участникам</small></span></label>

      <fieldset className="event-form-scope"><legend>Для кого событие</legend>{sharedAllowed && <SegmentedNav label="Область события"><button type="button" aria-pressed={!form.shared} onClick={() => { if (form.shared) changeScope(false) }}>Выбранные точки</button><button type="button" aria-pressed={form.shared} onClick={() => { if (!form.shared) changeScope(true) }}>Вся организация</button></SegmentedNav>}
        {!form.shared && <div className="event-point-picker">{points.map(point => <label className="event-point-option" data-selected={form.locationIds.includes(point.id)} {...locationAccent(point.id)} key={point.id}><EventIcon kind="place" /><span>{point.name}</span><input type="checkbox" name="locationIds" value={point.id} checked={form.locationIds.includes(point.id)} onChange={() => togglePoint(point.id)} /></label>)}</div>}
        {locations.isLoading && <Skeleton label="Загружаем точки…" className="event-muted" />}{locations.isError && <p className="form-inline-error">Не удалось загрузить точки. <button type="button" onClick={() => void locations.refetch()}>Повторить</button></p>}
      </fieldset>
      <fieldset className="event-form-audience"><legend>Получатели</legend><Select aria-label="Выбор получателей" value={form.audienceMode} onChange={action => field('audienceMode', action.target.value as EventFormInput['audienceMode'])}><option value="ALL">Все сотрудники выбранной области</option><option value="ROLES">По роли в точке</option><option value="SELECTED">Конкретные сотрудники</option></Select>
        {form.audienceMode === 'ROLES' && <div className="event-role-picker">{roles.data?.roles.map(role => <label className="event-check" key={role.id}><input type="checkbox" name="audienceAccessRoleIds" value={role.id} checked={form.audienceAccessRoleIds?.includes(role.id) ?? false} onChange={() => {field('audienceRoles',[]);field('audienceAccessRoleIds', form.audienceAccessRoleIds?.includes(role.id) ? form.audienceAccessRoleIds.filter(value=>value!==role.id) : [...(form.audienceAccessRoleIds??[]),role.id])}} /><span>{role.name}</span></label>)}</div>}
        {form.audienceMode === 'SELECTED' && <><input name="recipientSearch" aria-label="Поиск получателей" placeholder="Найти сотрудника" value={memberSearch} onChange={action => setMemberSearch(action.target.value)} /><div className="event-member-picker">{candidates.filter(member => member.name.toLocaleLowerCase().includes(memberSearch.toLocaleLowerCase())).map(member => <div className="event-check" key={member.id}><input aria-label={`Выбрать: ${member.name}`} type="checkbox" name="memberIds" value={member.id} checked={form.memberIds.includes(member.id)} onChange={() => field('memberIds', form.memberIds.includes(member.id) ? form.memberIds.filter(id => id !== member.id) : [...form.memberIds, member.id])} /><MemberAvatar memberId={member.id} className="app-avatar" name={member.name} url={member.avatarUrl} /><MemberProfileLink memberId={member.id}><span>{member.name}</span></MemberProfileLink></div>)}</div></>}
        {members.isFetching ? <Skeleton label="Загружаем получателей…" className="event-muted" /> : members.isError ? <p className="form-inline-error">Не удалось загрузить получателей. <button type="button" onClick={() => void members.refetch()}>Повторить</button></p> : <p className="event-muted">{keepsSnapshot && event ? `Сохранённый состав: ${event.recipientCount}` : `В выбранном составе: ${preview.length}`}</p>}
        {event && <label className="event-check"><input type="checkbox" name="refreshRecipients" checked={form.refreshRecipients} onChange={action => field('refreshRecipients', action.target.checked)} /><span>Обновить состав по текущим назначениям</span></label>}
        <p className="event-muted">Состав фиксируется при публикации.</p>
      </fieldset>
      {error && <p className="form-inline-error" role="alert">{error}</p>}

    </form>
  </DocumentDialog>}</AnimatedOverlay>
}
