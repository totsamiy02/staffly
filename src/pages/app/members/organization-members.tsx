import {useFormSafety} from '../../../app/forms/use-form-safety.ts'
import TeamFilters from './team-filters'
import { locationAccent as positionAccent } from '../../../app/organizations/format.ts'
import Skeleton from '../../../component/ui/skeleton.tsx'
import { MembersSkeleton } from '../shared/list-skeleton.tsx'
import ModuleIcon from '../../../component/ui/module-icon.tsx'
import { useSearchParams } from 'react-router-dom'
import SegmentedNav from '../../../component/ui/segmented-nav/segmented-nav.tsx'
import MemberArchive from './member-archive.tsx'
import { useModuleFilters } from '../../../app/workspace/module-filters.ts'
import { useSubscription } from '../../../app/subscriptions/context.ts'
import PageHeading from '../../../component/ui/page-heading/page-heading.tsx'
import { AccessIcon } from '../settings/access/access-elements.tsx'
import MemberDepartureDialog from './member-departure-dialog.tsx'
import AsyncPanel from '../../../component/ui/async-panel.tsx'
import MemberAvatar from '../../../component/ui/member-avatar.tsx'
import { useMemberProfile } from '../../../app/member-profile/context.tsx'
import { useAccessRoles } from '../../../app/access/queries.ts'
import { MemberAccessDialog } from '../settings/access/access-settings.tsx'
import { canAccess } from '../../../app/access/catalog.ts'
import './members.scss'
import MemberInvitations from './member-invitations.tsx'
import { useLocationAccent, type LocationAccent } from '../../../app/organizations/location-tones.ts'
import DocumentActionsMenu from '../documents/document-actions-menu.tsx'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import { useSchedulePlanning } from '../../../app/schedule/planning/planning.ts'
import RoleBadge from '../../../component/ui/role-badge/role-badge.tsx'
import Select from '../../../component/ui/select/select.tsx'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../../../app/auth/auth-context.tsx'
import { useOrganizationMembers, useLocations } from '../../../app/organizations/queries.ts'
import type { OrganizationMember, OrganizationSummary } from '../../../app/organizations/types.ts'
import Avatar from '../../../component/ui/avatar/avatar.tsx'


function memberCountLabel(count: number) {
  const form = new Intl.PluralRules('ru-RU').select(count)
  return `${count} ${form === 'one' ? 'сотрудник' : form === 'few' ? 'сотрудника' : 'сотрудников'}`
}

export default function OrganizationMembers({ organization, mobile=false }: { organization: OrganizationSummary; mobile?:boolean }) {
  const [params,setParams]=useSearchParams()
  const archive=params.get('tab')==='archive',allowed=canAccess(organization,'members.remove')
  const navigation=allowed?<SegmentedNav label="Список сотрудников" className="members-navigation"><button type="button" aria-pressed={!archive} onClick={()=>setParams(p=>{p.delete('tab');return p})}>Действующие</button><button type="button" aria-pressed={archive} onClick={()=>setParams(p=>{p.set('tab','archive');return p})} aria-label="Архив сотрудников">{mobile?'Архив':'Архив сотрудников'}</button></SegmentedNav>:null
  return archive&&allowed?<MemberArchive mobile={mobile} organization={organization} navigation={navigation}/>:<ActiveMembers mobile={mobile} organization={organization} navigation={navigation}/>
}
function ActiveMembers({ organization,navigation,mobile }: { mobile:boolean; organization: OrganizationSummary;navigation:ReactNode }) {
  const locationAccent = useLocationAccent()
  const subscription = useSubscription()
  const { apiRequest, user } = useAuth()
  const queryClient = useQueryClient()
  const filters = useModuleFilters('employees', organization.id, { search: '', role: '', page: 1, pageSize: mobile?10:20, ...(mobile?{order:''}:{}), positionId: '', pointId: '' }, { pointId: value => value !== 'all' },mobile)
  const [order='',setOrder]=filters.field('order')
  const [search, setSearch] = filters.field('search')
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const [role, setRole] = filters.field('role')
  const [page, setPage] = filters.field('page')
  const [pageSize, setPageSize] = filters.field('pageSize')
  const [inviting, setInviting] = useState(false)
  const [positionId, setPositionId] = filters.field('positionId')
  const [pointId, setPointId] = filters.field('pointId')
  const accessRoles = useAccessRoles(organization.id)
  const points = useLocations(organization.id)
  const owner = organization.organizationRole === 'OWNER' || organization.role === 'OWNER'
  const manageable = points.data?.locations.filter(point => !point.archivedAt && (owner || point.permissions?.includes('members.assign'))) ?? []
  const [accessMemberId, setAccessMemberId] = useState<string | null>(null)
  const [assignMember, setAssignMember] = useState<OrganizationMember | null>(null)
  const [assignmentPointId, setAssignmentPointId] = useState(organization.locationId ?? '')
  const planning = useSchedulePlanning(organization.id)
  const positions = planning.data?.positions.filter(item => item.isActive) ?? []
  useEffect(() => {
    if (planning.data && positionId && positionId !== 'unassigned' && !planning.data.positions.some(item => item.id === positionId && item.isActive)) { setPositionId(''); setPage(1) }
    if (planning.data && !planning.data.positions.some(item => item.isActive) && positionId) { setPositionId(''); setPage(1) }
  }, [planning.data, positionId, setPositionId, setPage])
  const members = useOrganizationMembers(organization.id, { page, pageSize, order:mobile&&order||undefined, search: debouncedSearch || undefined, accessRoleId: role || undefined, positionId: positionId || undefined, directory: true, pointId: pointId || undefined })
  const canManage = owner || ['members.invite','members.assign','members.remove','members.exclude','members.positions'].some(key => organization.permissions?.includes(key))
  const [positionMember, setPositionMember] = useState<OrganizationMember | null>(null)
  const [savedMessage, setSavedMessage] = useState('')
  useEffect(() => { if (!savedMessage) return; const timer = window.setTimeout(() => setSavedMessage(''), 4500); return () => window.clearTimeout(timer) }, [savedMessage])
  const [removeEntireOrganization, setRemoveEntireOrganization] = useState(false)
  const [pendingRemoval, setPendingRemoval] = useState<OrganizationMember | null>(null)
  const profile = useMemberProfile()
  const menuStart=useRef(0)
  const Menu=mobile?'dialog':'div'
  const [actionsMemberId, setActionsMemberId] = useState<string | null>(null)
  useEffect(() => {
    function closeOutside(event: MouseEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('.member-row--open')) { setActionsMemberId(null) }
    }
    function closeEscape(event: KeyboardEvent) { if (event.key === 'Escape') { setActionsMemberId(null) } }
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', closeEscape)
    return () => { document.removeEventListener('mousedown', closeOutside); document.removeEventListener('keydown', closeEscape) }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => { setDebouncedSearch(search.trim()) }, 300)
    return () => window.clearTimeout(timer)
  }, [search])
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['organization-members', organization.id] }),
    queryClient.invalidateQueries({ queryKey: ['organizations'] }),
  ])
  const assignment = useMutation({ mutationFn: () => apiRequest(`/organizations/${organization.id}/locations/${assignmentPointId}/members`, { method: 'POST', body: { memberId: assignMember!.id } }), onSuccess: async () => { setAssignMember(null); setSavedMessage('Сотрудник назначен в точку'); await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ['locations', organization.id] })]) } })
  const pagination = members.data?.pagination
  return <section className="members-page">{accessMemberId && <MemberAccessDialog org={organization.id} memberId={accessMemberId} onClose={() => setAccessMemberId(null)} />}<PageHeading count={mobile?pagination?.total:undefined} title="Сотрудники" description="Управление командой, ролями и доступами." actions={canAccess(organization, 'members.invite') && <button className="app-primary app-action-icon" onClick={() => { const limit = subscription.subscription?.limits.members; if (limit && subscription.usage && subscription.usage.members >= limit) subscription.request({ kind: 'members', requiredPlan: subscription.subscription?.effectivePlan === 'FREE' ? 'TEAM' : subscription.subscription?.effectivePlan === 'TEAM' ? 'BUSINESS' : null, message: `Все ${limit} мест заняты. Бывшие сотрудники не занимают места.` }); else setInviting(true) }}><ModuleIcon section="invitation" />Пригласить сотрудника</button>} />
    {navigation}
    {savedMessage && <p className="app-alert" role="status">{savedMessage}</p>}

    <div className="members-toolbar"><label><span>Поиск сотрудника</span><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder={mobile?'Имя или почта':'Имя или рабочая почта'} /></label>{mobile?<TeamFilters org={organization.id} search={search} roles={accessRoles.data?.roles??[]} positions={positions} points={points.data?.locations.filter(p=>!p.archivedAt&&(owner||p.permissions?.includes('members.view')))??[]} value={{role,positionId,pointId,pageSize,order}} apply={v=>{setOrder(v.order);setRole(v.role);setPositionId(v.positionId);setPointId(v.pointId);setPageSize(v.pageSize);setPage(1)}}/>:<><label><span>Роль</span><Select value={role} onChange={(event) => { setRole(event.target.value); setPage(1) }}><option value="">Все роли</option>{accessRoles.data?.roles.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</Select></label>{positions.length > 0 && <label><span>Должность</span><Select value={positionId} onChange={event => { setPositionId(event.target.value); setPage(1) }}><option value="">Все должности</option><option value="unassigned">Без должности</option>{positions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>}<label><span>Точка</span><Select value={pointId} onChange={event => { setPointId(event.target.value); setPage(1) }}><option value="">Все точки</option>{points.data?.locations.filter(point => !point.archivedAt).map(point => <option key={point.id} value={point.id}>{point.name}</option>)}</Select></label></>}</div><p className="members-count">{pagination ? memberCountLabel(pagination.total) : 'Сотрудники организации'}</p>
    <AsyncPanel pending={members.isLoading} identity={`${page}:${pageSize}:${debouncedSearch}:${role}:${positionId}:${pointId}`} minHeight={320} label="Загружаем участников…" pendingContent={<MembersSkeleton />}>{ members.isError ? <div className="app-state">Не удалось загрузить участников.</div> : !members.data?.members.length ? <div className="app-state"><p>По выбранным условиям сотрудники не найдены.</p>
      {(search || role || positionId || pointId) && <button className="app-secondary" onClick={() => {
        setSearch('')
        setRole('')
        setPointId('')
        setPositionId('')
        setPage(1)
      }}>Сбросить фильтры</button>}</div> : <><div className="members-table" role="table" aria-label="Сотрудники организации"><div className="members-table-head" role="row"><span role="columnheader">Сотрудник</span><span role="columnheader">Должности</span><span role="columnheader">Точки</span><span role="columnheader">Роль</span><span role="columnheader">Действия</span></div>{members.data.members.map((member) => {
      const isOwner = member.role === 'OWNER'
      const inCurrentPoint = member.locations?.some(point => point.locationId === organization.locationId)
      const canEditCurrent = canAccess(organization, 'members.positions') && Boolean(inCurrentPoint)
      const canRemove = canAccess(organization, 'members.remove') && inCurrentPoint && !isOwner && member.userId !== user?.id && (owner || member.role === 'MEMBER')
      const names=mobile?member.locations?.map(l=>points.data?.locations.find(p=>p.id===l.locationId)?.name).filter(Boolean):undefined
      const actionsOpen = actionsMemberId === member.id
      return <div className={`member-row${actionsOpen ? ' member-row--open' : ''}`} key={member.id} role="row">
        <div className="member-summary" role="cell">
        <button type="button" className="member-profile-trigger" onClick={() => { profile?.open(member.id, { locationId: pointId || (mobile && inCurrentPoint && organization.locationId) || member.locations?.find(point => points.data?.locations.find(item => item.id === point.locationId)?.permissions?.includes('members.view'))?.locationId || organization.locationId }); setActionsMemberId(null) }}>
          <span className="member-avatar"><Avatar url={member.avatarUrl} initials={mobile} name={member.displayName} className="app-avatar" /><i className={member.online ? 'member-presence member-presence--online' : 'member-presence'} /></span>
          <span className="member-row__identity"><strong>{member.displayName}{member.userId === user?.id ? mobile?' · вы':' (вы)' : ''}</strong>{mobile?<><small>{member.positions?.map(p=>p.name).join(' · ')||'Без должности'}</small><small className="team-meta">{member.accessRoleName??member.accessAssignments?.find(a=>a.locationId===organization.locationId)?.roleName??<RoleBadge role={isOwner?member.role:member.locations?.find(l=>l.locationId===organization.locationId)?.role??member.role}/>}<span className="directory-sites"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/></svg>{isOwner?'Все точки':names?.length?names[0]+(names.length>1?' +'+(names.length-1):''):'Без точки'}</span></small></>:<span>{member.email}</span>}</span>
        </button>
        </div>
        <div className="member-tags member-positions-cell" role="cell" data-label="Должности">{!member.positions?.length && <span className="member-empty">Не назначены</span>}
          <MemberLabels labels={(member.positions ?? []).map(position => ({ id: position.id, name: position.name }))} limit={3} label="Должности" />
        </div><div className="member-tags member-locations-cell" role="cell" data-label="Точки">{isOwner ? <span className="member-empty">Все точки</span> : !member.locations?.length ? <span className="member-empty">Не назначены</span> : <MemberLabels labels={(member.locations ?? []).flatMap(point => { const location = points.data?.locations.find(item => item.id === point.locationId); return location && !location.archivedAt ? [{ id: location.id, name: location.name, accent: locationAccent(location.id) }] : [] })} limit={2} label="Точки" />}
        </div>
        <div role="cell" data-label="Роль" className="member-role-cell"><RoleBadge role={isOwner ? member.role : member.locations?.find(point => point.locationId === organization.locationId)?.role ?? member.role} name={member.accessRoleName ?? member.accessAssignments?.find(a=>a.locationId===organization.locationId)?.roleName ?? undefined} />{member.accessAssignments?.map(a => <small className="member-access-scope" key={a.locationId}>{a.roleName} · {points.data?.locations.find(p => p.id === a.locationId)?.name ?? "Точка"}</small>)}</div>

        {canManage && <div className="member-actions-host" role="cell"><button type="button" className="member-more" id={`member-actions-${member.id}`} aria-label={`Действия с сотрудником ${member.displayName}`} aria-expanded={actionsOpen} onClick={() => { setActionsMemberId(actionsOpen ? null : member.id);  }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="5" r="1.5" fill="currentColor" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /><circle cx="12" cy="19" r="1.5" fill="currentColor" /></svg></button>{actionsOpen && <Menu ref={(node:HTMLElement|null)=>{if(node instanceof HTMLDialogElement&&!node.open)node.showModal()}} onTouchStart={e=>menuStart.current=e.touches[0].clientY} onTouchEnd={e=>{if(mobile&&e.changedTouches[0].clientY-menuStart.current>60&&e.currentTarget.scrollTop===0)setActionsMemberId(null)}} onClick={e=>{if(mobile&&e.clientY<e.currentTarget.getBoundingClientRect().top)setActionsMemberId(null)}} className="member-actions-menu" aria-label={`Действия с сотрудником ${member.displayName}`}>{mobile&&<button className="member-action-item" onClick={()=>setActionsMemberId(null)}>‹ Назад · {member.displayName}</button>}{owner && <button className="member-action-item"  onClick={() => {setAccessMemberId(member.id);setActionsMemberId(null)}}><AccessIcon name="shield" /><span>Настроить доступ / Итоговые права</span></button>}
          <button disabled={!canEditCurrent} type="button" title={!canEditCurrent?"Нужно назначение в текущей точке и право менять должности":undefined} className="member-action-item" onClick={() => { setPositionMember(member); setActionsMemberId(null) }}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="7" width="16" height="13" rx="2" /><path d="M9 7V4h6v3M4 12h16M10 12v3h4v-3" /></svg><span>Назначить должности</span></button>
          {canAccess(organization,'members.assign') && (owner || member.role === 'MEMBER') && <button type="button" className="member-action-item" onClick={() => { assignment.reset(); setAssignmentPointId(manageable.find(point => !member.locations?.some(item => item.locationId === point.id))?.id ?? ''); setAssignMember(member); setActionsMemberId(null) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 12c-2 4-6 8-6 8S3 13 3 8a7 7 0 0 1 14 0" /><circle cx="10" cy="8" r="2" /><path d="M19 12v8M15 16h8" /></svg><span>Назначить в точку</span></button>}
          {canAccess(organization,'members.exclude') && !isOwner && member.userId !== user?.id && <button type="button" className="member-action-item member-action-item--danger" onClick={() => { setRemoveEntireOrganization(true); setPendingRemoval(member); setActionsMemberId(null) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4H4v16h6M9 12h12m-4-4 4 4-4 4" /></svg><span>Исключить из организации</span></button>}
          {canRemove && <button type="button" className="member-action-item member-action-item--danger" onClick={() => { setRemoveEntireOrganization(false); setPendingRemoval(member); setActionsMemberId(null) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" /></svg><span>Убрать из точки</span></button>}
        </Menu>}</div>}

      </div>
    })}</div>{pagination && <nav className="members-pagination" aria-label="Страницы сотрудников"><button className="app-secondary" disabled={page <= 1 || members.isFetching} onClick={() => setPage((value) => Math.max(1, value - 1))}>Назад</button><span>Страница {pagination.page} из {pagination.pages}</span><button className="app-secondary" disabled={page >= pagination.pages || members.isFetching} onClick={() => setPage((value) => value + 1)}>Далее</button>{!mobile&&<label className="members-page-size"><span>Показывать по:</span><Select value={String(pageSize)} onChange={event => { setPageSize(Number(event.target.value)); setPage(1) }}>{[10, 20, 50].map(size => <option key={size} value={size}>{size}</option>)}</Select></label>}</nav>}</>}</AsyncPanel>
    {inviting && <MemberInvitations organization={organization} onClose={() => setInviting(false)} />}
    {assignMember && <AnimatedOverlay variant="modal" dismissible={!assignment.isPending} onClose={() => setAssignMember(null)}>{close => <DocumentDialog className="members-dialog member-assignment-dialog" title="Назначить в точку" eyebrow="Сотрудники" busy={assignment.isPending} onClose={close}><form onSubmit={event => { event.preventDefault(); assignment.mutate() }}><div className="member-positions-person"><MemberAvatar memberId={assignMember.id} url={assignMember.avatarUrl} name={assignMember.displayName} className="app-avatar" /><div><strong>{assignMember.displayName}</strong><RoleBadge role={assignMember.role} /></div></div><label><span>Точка</span><Select required value={assignmentPointId} onChange={event => setAssignmentPointId(event.target.value)}><option value="">Выберите точку</option>{manageable.filter(point => !assignMember.locations?.some(item => item.locationId === point.id)).map(point => <option key={point.id} value={point.id}>{point.name}</option>)}</Select></label><p className="member-assignment-dialog__hint">Сотрудник появится в команде выбранной точки. Права доступа можно изменить в его профиле.</p>{assignment.error && <p className="form-inline-error" role="alert">{assignment.error.message}</p>}<footer><button type="button" className="app-secondary" disabled={assignment.isPending} onClick={close}>Отмена</button><button className="app-primary" disabled={assignment.isPending || !assignmentPointId}>Назначить</button></footer></form></DocumentDialog>}</AnimatedOverlay>}
    {positionMember && <MemberPositions organization={organization} member={positionMember} onClose={() => setPositionMember(null)} onSaved={() => { setSavedMessage('Должности сотрудника сохранены'); setPositionMember(null) }} />}
    {pendingRemoval && <MemberDepartureDialog mobile={mobile} organization={organization} memberId={pendingRemoval.id} scope={removeEntireOrganization ? 'organization' : 'location'} onClose={() => setPendingRemoval(null)} />}

  </section>
}

export function MemberPositions({ organization, member, onClose, onSaved }: { organization: OrganizationSummary; member: OrganizationMember; onClose: () => void; onSaved: () => void }) {
  const planning = useSchedulePlanning(organization.id, organization.locationId)
  const { apiRequest } = useAuth()
  const client = useQueryClient()
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => { const previous = document.activeElement; return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); else document.getElementById('member-actions-' + member.id)?.focus() } }, [member.id])
  const [selected, setSelected] = useState(() => member.positions?.map(item => item.id) ?? [])
  const [search, setSearch] = useState('')
  const positions = planning.data?.positions.filter(item => item.isActive) ?? []
  const activeSelected = selected.filter(id => positions.some(item => item.id === id))
  const initial = (member.positions ?? []).map(item => item.id).filter(id => positions.some(item => item.id === id))
  const dirty = [...activeSelected].sort().join(',') !== [...initial].sort().join(',')
  const mutation = useMutation({
    mutationFn: () => apiRequest(`/organizations/${organization.id}/members/${member.id}/positions${organization.locationId ? `?locationId=${organization.locationId}` : ''}`, { method: 'PUT', body: { positionIds: activeSelected } }),
    onSuccess: async () => { await Promise.all([client.invalidateQueries({ queryKey: ['organization-members', organization.id] }), client.invalidateQueries({ queryKey: ['schedule-planning', organization.id] }), client.invalidateQueries({ queryKey: ['member-profile', organization.id] })]); onSaved() },
  })
  const positionGuard=useFormSafety({scope:'member-positions:'+organization.id+':'+member.id,value:selected,dirty,busy:mutation.isPending})
  const available = positions.filter(item => !selected.includes(item.id) && item.name.toLocaleLowerCase('ru-RU').includes(search.trim().toLocaleLowerCase('ru-RU')))
  return <AnimatedOverlay variant="modal" dismissible={!mutation.isPending} beforeClose={positionGuard.confirmClose} onClose={onClose}>{close => <DocumentDialog className="members-dialog member-positions-dialog" title="Должности сотрудника" eyebrow="Рабочие функции" busy={mutation.isPending} onClose={close}><div ref={dialog}>
    <div className="member-positions-person"><MemberAvatar memberId={member.id} url={member.avatarUrl} name={member.displayName} className="app-avatar" /><div><strong>{member.displayName}</strong><span>{member.email}</span></div></div>
    {planning.isLoading ? <Skeleton label="Загружаем должности…" /> : planning.isError ? <div className="app-state"><p>Не удалось загрузить должности.</p><button className="app-secondary" onClick={() => void planning.refetch()}>Повторить</button></div> : <>
      <section aria-label="Назначенные должности"><h3>Назначены <span>{activeSelected.length}</span></h3><div className="member-positions-selected">{activeSelected.length ? positions.filter(item => activeSelected.includes(item.id)).map(item => <button type="button" key={item.id} disabled={mutation.isPending} aria-label={`Снять должность ${item.name}`} onClick={() => { setSelected(current => current.filter(id => id !== item.id)); dialog.current?.querySelector('input')?.focus() }}>{item.name}<span aria-hidden="true">×</span></button>) : <p>Должности пока не назначены</p>}</div></section>
      <section><label htmlFor="position-search">Добавить должность</label><input id="position-search" type="search" autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Поиск по названию" /><div className="member-positions-options">{available.map(item => <button type="button" key={item.id} disabled={mutation.isPending || activeSelected.length >= 20} aria-label={`Добавить должность ${item.name}`} onClick={() => { setSelected(current => [...current, item.id]); setSearch(''); dialog.current?.querySelector('input')?.focus() }}><span>{item.name}</span><span aria-hidden="true">+</span></button>)}{!available.length && <p>{!positions.length ? 'В организации ещё нет должностей. Создайте их в настройках расписания.' : search ? 'Совпадений нет' : 'Все должности уже выбраны'}</p>}</div></section>
      {activeSelected.length >= 20 && <p className="member-positions-note">Можно назначить до 20 должностей.</p>}
    </>}
    {mutation.error && <p className="form-inline-error" role="alert">{mutation.error instanceof Error ? mutation.error.message : 'Не удалось сохранить должности.'}</p>}
    <footer><span className="member-positions-note">{dirty ? 'Изменения ещё не сохранены' : 'Должности не меняют права доступа'}</span><div><button type="button" className="app-secondary" disabled={mutation.isPending} onClick={close}>Отмена</button><button type="button" className="app-primary" disabled={!dirty || mutation.isPending || !planning.data || planning.isError} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Сохраняем…' : 'Сохранить'}</button></div></footer>
  </div></DocumentDialog>}</AnimatedOverlay>
}

function MemberLabels({ labels, limit, label }: { labels: { id: string; name: string; accent?: LocationAccent }[]; limit: number; label: string }) {
  if (!labels.length) return null
  const badge = (item: typeof labels[number]) => <span className={`member-tag${item.accent ? ' location-badge' : ''}`} {...(item.accent ?? positionAccent(item.name))} key={item.id} title={item.name}>{item.accent && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>}<span>{item.name}</span></span>
  return <div className="member-tags-group" aria-label={label}>{labels.slice(0, limit).map(badge)}{labels.length > limit && <DocumentActionsMenu className="member-tags-more" label={`${label}: ещё ${labels.length - limit}`} trigger={`+${labels.length - limit}`}><strong>{label}</strong>{labels.slice(limit).map(badge)}</DocumentActionsMenu>}</div>
}
