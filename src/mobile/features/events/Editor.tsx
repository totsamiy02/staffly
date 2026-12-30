import { useState } from 'react'
import type { OrganizationSummary } from '../../../app/organizations/types'
import type { StaffEvent, EventAudienceMode } from '../../../app/events/types'
import { eventTimezoneLabel } from '../../../app/events/format'
import { useEventEditor } from '../../../pages/app/events/use-event-editor'
import FormDraftNotice from '../../../component/ui/form-draft-notice'
import MemberAvatar from '../../../component/ui/member-avatar'
import DatePicker, { TimeInput } from '../../../component/ui/date-picker/date-picker'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay'
import DocumentDialog from '../../../component/ui/modal/document-dialog'
import { Icon } from '../../components/controls'
import { Sheet } from './Detail'
const modes = {
  ALL: 'Все сотрудники выбранной области',
  ROLES: 'По ролям',
  SELECTED: 'Конкретные сотрудники',
}
const titles = {
  scope: 'Область события',
  audience: 'Получатели',
  roles: 'Выбрать роли',
  people: 'Выбрать сотрудников',
  preview: 'Состав получателей',
}
export default function Editor({
  organization,
  event,
  onClose,
  onSaved,
}: {
  organization: OrganizationSummary
  event?: StaffEvent
  onClose: () => void
  onSaved: (item: StaffEvent) => void
}) {
  const {
    form: f,
    field,
    setForm,
    withEnd,
    setWithEnd,
    locations,
    points,
    members,
    roles,
    candidates,
    sharedAllowed,
    changeScope,
    togglePoint,
    timezone,
    memberSearch,
    setMemberSearch,
    keepsSnapshot,
    preview,
    actions,
    safety,
    submit,
    error,
    reset,
  } = useEventEditor(organization, event, onSaved)
  const [panel, show] = useState<keyof typeof titles | null>(null)
  const closePanel = () => show(null)
  const busy = actions.save.isPending
  const [dismissedConflict, dismissConflict] = useState(0)
  const failure = actions.save.error as (Error & { code?: string }) | null
  const conflict = event && failure?.code === 'CONCURRENT_UPDATE'
  const returnToEditor = () => dismissConflict(actions.save.submittedAt)
  const recipients = keepsSnapshot && event ? event.recipients : preview
  const count = keepsSnapshot && event ? event.recipientCount : preview.length
  const invalid = !!(
    (f.audienceMode === 'ROLES' && (roles.isError || roles.isLoading)) ||
    members.isError ||
    members.isFetching ||
    locations.isError ||
    locations.isLoading ||
    !members.data ||
    members.fetchStatus === 'paused'
  )
  const input = (
    key: 'title' | 'typeLabel' | 'place' | 'meetingUrl',
    label: string,
    placeholder: string,
    maxLength: number,
  ) => (
    <label>
      {label}
      <input
        required={key === 'title'}
        type={key === 'meetingUrl' ? 'url' : 'text'}
        name={key}
        value={f[key]}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => field(key, e.target.value)}
      />
    </label>
  )
  const toggle = (key: 'important' | 'refreshRecipients', text: string) => (
    <label className="ev-switch">
      {text}
      <input type="checkbox" name={key} checked={!!f[key]} onChange={(e) => field(key, e.target.checked)} />
    </label>
  )
  const selectedRoles =
    roles.data?.roles.filter(
      (r) =>
        f.audienceAccessRoleIds?.includes(r.id) ||
        (r.systemCode && r.systemCode !== 'OWNER' && f.audienceRoles.includes(r.systemCode)),
    ) ?? []
  const choose = (mode: EventAudienceMode) => {
    if (mode !== f.audienceMode)
      setForm((prev) => ({
        ...prev,
        audienceMode: mode,
        memberIds: [],
        audienceRoles: [],
        audienceAccessRoleIds: [],
        refreshRecipients: true,
      }))
    show(mode === 'ALL' ? null : mode === 'ROLES' ? 'roles' : 'people')
  }
  return (
    <AnimatedOverlay variant="modal" onClose={onClose} beforeClose={safety.confirmClose} dismissible={!busy}>
      {(close) => (
        <DocumentDialog
          unstyled
          className="ev-screen"
          title={event ? 'Редактировать событие' : 'Новое событие'}
          onClose={close}
          headerContent={
            <header className="ev-bar">
              <button disabled={busy} aria-label="Назад" onClick={close}>
                <Icon name="back" />
              </button>
              <strong>{event ? 'Редактирование' : 'Создание'}</strong>
              <button disabled={busy} onClick={reset}>
                Сбросить
              </button>
            </header>
          }
        >
          <h1>{event ? 'Редактировать событие' : 'Новое событие'}</h1>
          <FormDraftNotice form={safety} mobile />
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              <h3>Основное</h3>
              <div className="ev-group">
                {input('title', 'Название *', 'Например, месячная планёрка', 160)}
                <label>
                  Описание и повестка
                  <textarea
                    rows={3}
                    name="description"
                    maxLength={4000}
                    placeholder="Что запланировано и как подготовиться"
                    value={f.description}
                    onChange={(e) => field('description', e.target.value)}
                  />
                </label>
                {input('typeLabel', 'Тип события', 'Планёрка, проверка, обучение…', 80)}
              </div>
              <h3>Дата и время</h3>
              <div className="ev-group">
                <div className="ev-dates">
                  <label>
                    Дата начала *
                    <DatePicker
                      required
                      value={f.startDate}
                      onChange={(e) => field('startDate', e.target.value)}
                    />
                  </label>
                  <label>
                    Время начала *
                    <span className="ev-time">
                      <TimeInput
                        required
                        value={f.startTime}
                        onChange={(e) => field('startTime', e.target.value)}
                      />
                      <Icon name="clock" />
                    </span>
                  </label>
                </div>
                <label className="ev-switch">
                  Указать окончание
                  <input
                    name="withEnd"
                    type="checkbox"
                    checked={withEnd}
                    onChange={(e) => {
                      setWithEnd(e.target.checked)
                      if (e.target.checked && !f.endDate) field('endDate', f.startDate)
                    }}
                  />
                </label>
                {withEnd && (
                  <div className="ev-dates">
                    <label>
                      Дата окончания *
                      <DatePicker
                        required
                        min={f.startDate}
                        value={f.endDate ?? ''}
                        onChange={(e) => field('endDate', e.target.value)}
                      />
                    </label>
                    <label>
                      Время окончания *
                      <span className="ev-time">
                        <TimeInput
                          required
                          value={f.endTime ?? ''}
                          onChange={(e) => field('endTime', e.target.value)}
                        />
                        <Icon name="clock" />
                      </span>
                    </label>
                  </div>
                )}
                <div>
                  Часовой пояс<strong>{eventTimezoneLabel(timezone)}</strong>
                </div>
              </div>
              <h3>Место и подключение</h3>
              <div className="ev-group">
                {input('place', 'Место', 'Например, переговорная', 300)}
                {input('meetingUrl', 'Ссылка на встречу', 'https://…', 2048)}
              </div>
              <h3>Получатели</h3>
              <div className="ev-group">
                <button type="button" onClick={() => show('scope')}>
                  Область события
                  <strong>
                    {f.shared
                      ? 'Вся организация'
                      : points
                          .filter((p) => f.locationIds.includes(p.id))
                          .map((p) => p.name)
                          .join(', ') || 'Выберите точки'}
                    <Icon name="next" />
                  </strong>
                </button>
                <button type="button" onClick={() => show('audience')}>
                  Получатели
                  <strong>
                    {f.audienceMode === 'ALL' ? 'Все сотрудники' : modes[f.audienceMode]}
                    <Icon name="next" />
                  </strong>
                </button>
                {f.audienceMode !== 'ALL' && (
                  <button type="button" onClick={() => choose(f.audienceMode)}>
                    {f.audienceMode === 'ROLES' ? titles.roles : titles.people}
                  </button>
                )}
                {event && toggle('refreshRecipients', 'Обновить состав по текущим назначениям')}
                {locations.isError && (
                  <button type="button" className="ev-inline-error" onClick={() => void locations.refetch()}>
                    Не удалось загрузить точки. Повторить
                  </button>
                )}
                {members.isError ? (
                  <button type="button" className="ev-inline-error" onClick={() => void members.refetch()}>
                    Не удалось загрузить получателей. Повторить
                  </button>
                ) : members.isFetching ? (
                  <p>Загрузка получателей…</p>
                ) : (
                  members.data && (
                    <button type="button" onClick={() => show('preview')}>
                      {keepsSnapshot ? 'Сохранённый состав' : 'В выбранном составе'} · {count}
                    </button>
                  )
                )}
                {toggle('important', 'Важное событие')}
              </div>
              <small>
                Письмо о важном событии получат подписанные участники. Состав фиксируется при публикации.
              </small>
            </fieldset>
            {error && !conflict && <p role="alert">{error}</p>}
            {!f.shared && !f.locationIds.length && <p>Выберите хотя бы одну точку.</p>}
            <button className="ev-submit" type="submit" disabled={busy || invalid}>
              {busy ? 'Сохраняем…' : event ? 'Сохранить изменения' : 'Опубликовать'}
            </button>
          </form>
          {conflict && dismissedConflict !== actions.save.submittedAt && (
            <Sheet title="Событие уже изменено" confirm close={returnToEditor}>
              <p className="ev-conflict" role="alert">
                Другой руководитель уже изменил запись. Обновите карточку и проверьте актуальные данные.
              </p>
              <button
                className="ev-submit"
                onClick={() => {
                  returnToEditor()
                  void safety.close(onClose)
                }}
              >
                Обновить карточку
              </button>
              <button className="ev-clear" onClick={returnToEditor}>
                Вернуться к форме
              </button>
            </Sheet>
          )}
          {panel && (
            <Sheet title={titles[panel]} close={closePanel}>
              {panel === 'scope' && (
                <>
                  {sharedAllowed && (
                    <div className="ev-tabs">
                      {[false, true].map((shared) => (
                        <button
                          key={String(shared)}
                          aria-pressed={f.shared === shared}
                          onClick={() => {
                            if (f.shared !== shared) changeScope(shared)
                          }}
                        >
                          {shared ? 'Вся организация' : 'Выбранные точки'}
                        </button>
                      ))}
                    </div>
                  )}
                  {!f.shared && (
                    <div className="ev-group">
                      {points.map((p) => (
                        <button
                          aria-pressed={f.locationIds.includes(p.id)}
                          key={p.id}
                          onClick={() => togglePoint(p.id)}
                        >
                          <Icon name="org" />
                          {p.name}
                          {f.locationIds.includes(p.id) && <Icon name="ok" />}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
              {panel === 'audience' && (
                <div className="ev-group">
                  {(Object.keys(modes) as EventAudienceMode[]).map((mode) => (
                    <button key={mode} aria-pressed={mode === f.audienceMode} onClick={() => choose(mode)}>
                      <Icon name="users" />
                      {modes[mode]}
                      {mode === f.audienceMode && <Icon name="ok" />}
                    </button>
                  ))}
                </div>
              )}
              {panel === 'roles' && (
                <div className="ev-group">
                  {roles.isError ? (
                    <button onClick={() => void roles.refetch()}>Ошибка загрузки ролей. Повторить</button>
                  ) : roles.isLoading ? (
                    <p>Загрузка ролей…</p>
                  ) : (
                    roles.data?.roles.map((r) => {
                      const selected = selectedRoles.includes(r)
                      return (
                        <label className="ev-person ev-role" key={r.id}>
                          <Icon name="user" />
                          <span>
                            {r.name}
                            <small>{r.systemCode ? 'Системная роль' : 'Пользовательская роль'}</small>
                          </span>
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => {
                              const next = selectedRoles.filter((x) => x.id !== r.id).map((x) => x.id)
                              field('audienceRoles', [])
                              field('audienceAccessRoleIds', selected ? next : [...next, r.id])
                            }}
                          />
                        </label>
                      )
                    })
                  )}
                </div>
              )}
              {panel === 'people' && (
                <label className="ev-people-search">
                  <Icon name="search" />
                  <input
                    name="recipientSearch"
                    placeholder="Найти сотрудника"
                    aria-label="Поиск получателей"
                    value={memberSearch}
                    maxLength={160}
                    onChange={(e) => setMemberSearch(e.target.value)}
                  />
                </label>
              )}
              {(panel === 'people' || panel === 'preview') && (
                <div className="ev-group">
                  {members.isError ? (
                    <button onClick={() => void members.refetch()}>
                      Не удалось загрузить получателей. Повторить
                    </button>
                  ) : members.isFetching ? (
                    <p>Загрузка…</p>
                  ) : (
                    (panel === 'people'
                      ? candidates.filter((m) =>
                          m.name.toLowerCase().includes(memberSearch.trim().toLowerCase()),
                        )
                      : recipients
                    ).map((m) => (
                      <label className="ev-person" key={m.id}>
                        <MemberAvatar
                          memberId={m.id}
                          name={m.name}
                          url={m.avatarUrl}
                          className="app-avatar"
                        />
                        <span>
                          {m.name}
                          <small>
                            {{ OWNER: 'Владелец', ADMIN: 'Администратор', MEMBER: 'Сотрудник' }[m.role]}
                          </small>
                        </span>
                        {panel === 'people' && (
                          <input
                            type="checkbox"
                            checked={f.memberIds.includes(m.id)}
                            onChange={() =>
                              field(
                                'memberIds',
                                f.memberIds.includes(m.id)
                                  ? f.memberIds.filter((id) => id !== m.id)
                                  : [...f.memberIds, m.id],
                              )
                            }
                          />
                        )}
                      </label>
                    ))
                  )}
                </div>
              )}
              {panel !== 'audience' && (
                <button className="ev-submit" onClick={closePanel}>
                  Готово
                  {panel === 'people' && !invalid
                    ? ' · ' + f.memberIds.length
                    : panel === 'roles' && roles.data
                      ? ' · ' + selectedRoles.length
                      : ''}
                </button>
              )}
            </Sheet>
          )}
        </DocumentDialog>
      )}
    </AnimatedOverlay>
  )
}
