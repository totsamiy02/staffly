import { ToastContext } from '../../../component/ui/toast/toast-context'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay'
import { lazy, Suspense, useEffect, useState } from 'react'
import {
  createMemoryRouter,
  RouterProvider,
  useSearchParams,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthContext } from '../../../app/auth/auth-context'
import { SubscriptionContext } from '../../../app/subscriptions/context'

import { canAccess } from '../../../app/access/catalog'
import FormSafetyProvider from '../../../app/forms/form-safety-provider'
import TimeCorrectionProvider from '../../../pages/app/schedule/time/time-correction-provider'
import MemberProfileProvider from '../../../pages/app/members/profile/member-profile-provider'
import OrganizationMembers from '../../../pages/app/members/organization-members'
import { perform, codeOf, type Identity } from '../../../platform/android'
import { useContext } from 'react'
import { Exit } from '../../hooks/useAction'
import type { OrganizationSummary } from '../../../app/organizations/types'
import '../../../styles/theme.scss'
import '../../../styles/controls.scss'
import '../../../styles/skeleton.scss'
import '../../../pages/app/app.scss'
import './employees.css'

const Availability = lazy(() => import('../../../pages/app/schedule/availability/availability-workspace'))
const Request = lazy(() =>
  import('../../../pages/app/requests/request-drawer').then((module) => ({ default: module.RequestDrawer })),
)
const SelfExitWorkspace = lazy(() => import('../../../pages/app/organizations/self-exit-work'))
const Schedule = lazy(() => import('../schedule/Schedule'))
type Props = {
  user: Identity
  organization: OrganizationSummary
  section: 'schedule' | 'employees'
  target: string
  choose: (id: string) => void
  go: (item: 'schedule' | 'employees' | 'requests' | 'settings' | 'documents' | 'events', url: string) => void
}
async function unavailable(): Promise<never> {
  throw new Error('Эта операция доступна на сайте Staffly.')
}
export default function Employees({ user, organization, section, target, choose, go }: Props) {
  const org = organization.id,
    onExit = useContext(Exit)
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
  )
  const [router] = useState(() =>
    createMemoryRouter(
      [
        {
          path: '/app/organizations/:organizationId/:module/:section?/:draftId?/*',
          element: (
            <FormSafetyProvider>
              <Directory data={organization} section={section} choose={choose} go={go} />
            </FormSafetyProvider>
          ),
        },
      ],
      {
        initialEntries: [
          target ||
            '/app/organizations/' +
              org +
              (section === 'schedule' ? '/schedule' : '/members') +
              (organization.locationId ? '?location=' + organization.locationId : ''),
        ],
      },
    ),
  )
  useEffect(() => {
    document.body.classList.add('team-open')
    return () => {
      document.body.classList.remove('team-open')
      client.clear()
      router.dispose()
    }
  }, [client, router])
  return (
    <QueryClientProvider client={client}>
      <AuthContext.Provider
        value={{
          user: {
            firstName: null,
            lastName: null,
            middleName: null,
            phone: null,
            bio: null,
            avatarUrl: null,
            ...user,
          },
          loading: false,
          startupError: null,
          login: unavailable,
          verifyEmail: unavailable,
          completeYandex: unavailable,
          logout: unavailable,
          uploadImage: unavailable,
          uploadFile: unavailable,
          async previewFile(path, method, signal) {
            const id = path.match(/^\/media\/v2\/([a-f0-9-]+)$/i)?.[1]
            if (!id || (method && method !== 'GET')) return unavailable()
            signal?.throwIfAborted()
            const { src } = await perform('media', { id })
            signal?.throwIfAborted()
            const [header, data] = src.split(',')
            return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
              type: header.slice(5).split(';')[0],
            })
          },
          async downloadFile(path, name, method) {
            if (!path.startsWith('/organizations/' + org + '/') || (method && method !== 'GET'))
              return unavailable()
            await perform('saveWorkbook', { resource: path.slice(1), name })
          },
          updateUser: unavailable,
          retryStartup: unavailable,
          async apiRequest<T>(
            path: string,
            options = {} as { signal?: AbortSignal; method?: string; body?: unknown },
          ) {
            if (
              !path.startsWith('/organizations/' + org + '/') &&
              path.split('?')[0] !== '/organizations/' + org
            )
              return unavailable()
            options.signal?.throwIfAborted()
            try {
              const result = await perform('team', {
                resource: path.slice(1),
                verb: options.method ?? 'GET',
                body: options.body,
              })
              options.signal?.throwIfAborted()
              return result as T
            } catch (e) {
              if (codeOf(e) === '401') onExit('Сессия завершена. Войдите снова.')
              const info = (e as { data?: { status?: number; errors?: unknown; errorId?: string } })?.data
              if (info && e instanceof Error)
                Object.assign(e, { status: info.status, errors: info.errors, errorId: info.errorId })
              throw e
            }
          },
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>
  )
}

function Directory({
  data,
  section,
  choose,
  go,
}: { data: OrganizationSummary } & Pick<Props, 'section' | 'choose' | 'go'>) {
  const [params] = useSearchParams()
  const route = useLocation(),
    navigate = useNavigate()
  const request = params.get('request')
  const availability = params.get('availability')
  const scope = params.get('tab')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => setNotice(''), 4200)
    return () => clearTimeout(timeout)
  }, [notice])
  const calendar = section === 'schedule'
  const point = params.get('location')
  const page = route.pathname.split('/')[4]
  const pendingPoint = !!point && point !== data.locationId
  const url = route.pathname + route.search
  useEffect(() => {
    if (pendingPoint) {
      choose(point)
      return
    }
    if (!point && data.locationId) {
      const next = new URLSearchParams(params)
      next.set('location', data.locationId)
      navigate(route.pathname + '?' + next, { replace: true })
      return
    }
    if (page === 'schedule' && !calendar && !availability) go('schedule', url)
    else if ((page === 'employees' || page === 'members') && calendar) go('employees', url)
    else if (page === 'settings' && params.get('section') === 'schedule' && calendar)
      navigate('/app/organizations/' + data.id + '/schedule/settings' + route.search, { replace: true })
    else if (page === 'requests' || page === 'settings' || page === 'documents' || page === 'events')
      go(page, url)
  }, [url])
  if (pendingPoint || (!point && data.locationId)) return <p role="status">Загрузка точки…</p>
  return (
    <section className={calendar ? 'sc-app workspace-content' : 'team-app'}>
      {notice && (
        <button className="team-notice" onClick={() => setNotice('')}>
          {notice} ×
        </button>
      )}
      {!calendar && !canAccess(data, 'members.view') ? (
        <p>Нет доступа к сотрудникам этой точки.</p>
      ) : (
        <SubscriptionContext.Provider
          value={{
            subscription: data.subscription,
            available: (f) => !!data.subscription?.features.includes(f),
            request: (n) => setNotice(n.message ?? 'Ограничение тарифа'),
            choose: () => setNotice('Управление тарифом доступно на сайте.'),
          }}
        >
          <ToastContext.Provider value={setNotice}>
            <TimeCorrectionProvider organization={data}>
              <MemberProfileProvider mobile organization={data}>
                <Suspense fallback={<p role="status">Загрузка…</p>}>
                  {calendar ? (
                    <>
                      <Schedule organization={data} />
                      {params.has('selfExit') && <SelfExitWorkspace organization={data} shiftsOnly />}
                    </>
                  ) : (
                    <OrganizationMembers organization={data} mobile />
                  )}
                  {availability && (
                    <Availability
                      organization={{ ...data, locationId: params.get('location') ?? data.locationId }}
                    />
                  )}
                  {!calendar && request && (
                    <AnimatedOverlay variant="modal" onClose={() => navigate(-1)}>
                      {(close) => (
                        <Request
                          organization={data}
                          requestId={request}
                          scope={scope === 'mine' || scope === 'incoming' ? scope : 'history'}
                          onClose={close}
                          onEdit={() => {
                            setNotice('Редактирование заявки доступно на сайте Staffly.')
                            close()
                          }}
                        />
                      )}
                    </AnimatedOverlay>
                  )}
                </Suspense>
              </MemberProfileProvider>
            </TimeCorrectionProvider>
          </ToastContext.Provider>
        </SubscriptionContext.Provider>
      )}
    </section>
  )
}
