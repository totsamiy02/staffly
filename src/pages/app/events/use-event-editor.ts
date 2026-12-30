import { useFormSafety } from '../../../app/forms/use-form-safety.ts'
import { canAccess } from '../../../app/access/catalog.ts'
import { useAccessRoles } from '../../../app/access/queries.ts'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useLocations } from '../../../app/organizations/queries.ts'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import { useEventActions, useEventMembers } from '../../../app/events/queries.ts'
import type { EventFormInput, StaffEvent } from '../../../app/events/types.ts'
import { zonedDateAndTime } from '../../../app/schedule/date-utils.ts'
import { useLocationAccent } from '../../../app/organizations/location-tones.ts'
import { useToast } from '../../../component/ui/toast/toast-context.ts'
function initial(organization: OrganizationSummary, event?: StaffEvent): EventFormInput {
  const start = zonedDateAndTime(
    event?.startAt ?? new Date(Date.now() + 3600000).toISOString(),
    event?.timezone ?? organization.timezone,
  )
  const end = event?.endAt ? zonedDateAndTime(event.endAt, event.timezone) : null
  return {
    submissionKey: event?.id ?? crypto.randomUUID(),
    important: event?.important ?? false,
    title: event?.title ?? '',
    description: event?.description ?? '',
    typeLabel: event?.typeLabel ?? '',
    startDate: start.date,
    startTime: start.time,
    endDate: end?.date ?? null,
    endTime: end?.time ?? null,
    place: event?.place ?? '',
    meetingUrl: event?.meetingUrl ?? '',
    shared: event?.shared ?? false,
    locationIds:
      event?.locations.map((point) => point.id) ??
      (canAccess(organization, 'events.create') && organization.locationId ? [organization.locationId] : []),
    audienceMode: event?.audienceMode ?? 'ALL',
    audienceRoles: event?.audienceRoles ?? [],
    audienceAccessRoleIds: event?.audienceAccessRoleIds ?? [],
    memberIds: event?.recipients.map((member) => member.id) ?? [],
    refreshRecipients: false,
    ...(event ? { revision: event.revision } : {}),
  }
}
export function useEventEditor(
  organization: OrganizationSummary,
  event: StaffEvent | undefined,
  onSaved: (item: StaffEvent) => void,
) {
  const formId = useId()
  const locationAccent = useLocationAccent()
  const [form, setForm] = useState(() => initial(organization, event))
  const [withEnd, setWithEnd] = useState(Boolean(event?.endAt)),
    [memberSearch, setMemberSearch] = useState(''),
    [error, setError] = useState('')
  const locations = useLocations(organization.id),
    actions = useEventActions(organization.id),
    toast = useToast()
  const owner = !!organization.owner
  const roles = useAccessRoles(organization.id)
  const sharedAllowed = owner || !!organization.organizationPermissions?.includes('events.shared')
  const points = (locations.data?.locations ?? []).filter(
    (point) =>
      !point.archivedAt && (owner || point.permissions?.includes(event ? 'events.edit' : 'events.create')),
  )
  const members = useEventMembers(organization.id, form.shared, form.locationIds)
  const timezone =
    members.data?.timezone ??
    (form.shared || form.locationIds.length !== 1
      ? (organization.organizationTimezone ?? organization.timezone)
      : (points.find((point) => point.id === form.locationIds[0])?.timezone ??
        event?.timezone ??
        organization.timezone))
  const candidates = members.data?.members ?? []
  const preview =
    form.audienceMode === 'SELECTED'
      ? candidates.filter((member) => form.memberIds.includes(member.id))
      : form.audienceMode === 'ROLES'
        ? candidates.filter((member) =>
            form.audienceAccessRoleIds?.length
              ? member.accessRoleIds.some((role) => form.audienceAccessRoleIds!.includes(role))
              : member.locationRoles.some((role) => form.audienceRoles.includes(role)),
          )
        : candidates
  const sameSet = (left: string[], right: string[]) => [...left].sort().join() === [...right].sort().join()
  const keepsSnapshot =
    event &&
    !form.refreshRecipients &&
    form.shared === event.shared &&
    sameSet(
      form.locationIds,
      event.locations.map((point) => point.id),
    ) &&
    form.audienceMode === event.audienceMode &&
    sameSet(form.audienceRoles, event.audienceRoles) &&
    sameSet(form.audienceAccessRoleIds ?? [], event.audienceAccessRoleIds ?? []) &&
    (form.audienceMode !== 'SELECTED' ||
      sameSet(
        form.memberIds,
        event.recipients.map((member) => member.id),
      ))
  const safety = useFormSafety({
    scope: 'event-v1:' + organization.id + ':' + organization.locationId + ':' + (event?.id ?? 'new'),
    value: { form, withEnd },
    dirtyValue: { form: { ...form, submissionKey: undefined, revision: undefined }, withEnd },
    busy: actions.save.isPending,
    draft: true,
    revision: event?.revision,
    onRestore: (value) => {
      setForm(value.form)
      setWithEnd(value.withEnd)
    },
  })
  function field<K extends keyof EventFormInput>(key: K, value: EventFormInput[K]) {
    setForm((previous) => ({ ...previous, [key]: value }))
    setError('')
  }
  function togglePoint(id: string) {
    setForm((previous) => ({
      ...previous,
      locationIds: previous.locationIds.includes(id)
        ? previous.locationIds.filter((point) => point !== id)
        : [...previous.locationIds, id],
      memberIds: [],
      refreshRecipients: true,
    }))
    setError('')
  }
  function changeScope(shared: boolean) {
    setForm((previous) => ({
      ...previous,
      shared,
      locationIds: shared
        ? []
        : points.filter((point) => point.id === organization.locationId).map((point) => point.id),
      memberIds: [],
      refreshRecipients: true,
    }))
    setError('')
  }
  const submitting = useRef(false)
  async function submit(action: FormEvent) {
    action.preventDefault()
    if (
      submitting.current ||
      actions.save.isPending ||
      members.isFetching ||
      members.isError ||
      locations.isError
    )
      return
    setError('')
    if (!form.shared && !form.locationIds.length) {
      setError('Выберите хотя бы одну точку.')
      return
    }
    if (form.audienceMode === 'ROLES' && !form.audienceRoles.length && !form.audienceAccessRoleIds?.length) {
      setError('Выберите роль получателей.')
      return
    }
    if (form.audienceMode === 'SELECTED' && !form.memberIds.length) {
      setError('Выберите сотрудников.')
      return
    }
    if (!form.title.trim()) {
      setError('Укажите название события.')
      return
    }
    if (withEnd && form.endDate && form.endTime &&
        form.endDate + form.endTime <= form.startDate + form.startTime) {
      setError('Окончание должно быть позже начала.')
      return
    }
    if (!navigator.onLine) {
      setError('Нет подключения. Изменения не отправлены.')
      return
    }
    submitting.current = true
    try {
      const result = await actions.save.mutateAsync({
        eventId: event?.id,
        input: { ...form, endDate: withEnd ? form.endDate : null, endTime: withEnd ? form.endTime : null },
      })
      safety.markSaved()
      toast(event ? 'Событие обновлено' : 'Событие опубликовано', 'success')
      onSaved(result.event)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить событие.')
    } finally {
      submitting.current = false
    }
  }
  return {
    formId,
    locationAccent,
    form,
    setForm,
    withEnd,
    setWithEnd,
    memberSearch,
    setMemberSearch,
    error,
    locations,
    actions,
    roles,
    sharedAllowed,
    points,
    members,
    timezone,
    candidates,
    preview,
    keepsSnapshot,
    safety,
    field,
    togglePoint,
    changeScope,
    submit,
    reset: () => {
      setForm(initial(organization, event))
      setWithEnd(!!event?.endAt)
      setMemberSearch('')
      setError('')
    },
  }
}
