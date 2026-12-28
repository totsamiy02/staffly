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
type Props = { user: Identity; organization: OrganizationSummary; back: () => void }
async function unavailable(): Promise<never> {
  throw new Error('Эта операция доступна на сайте Staffly.')
}
export default function Employees({ user, organization, back }: Props) {
  const org = organization.id,
    onExit = useContext(Exit)
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
  )
  const [router] = useState(() =>
    createMemoryRouter(
      [
        {
          path: '*',
          element: (
            <FormSafetyProvider>
              <Directory data={organization} back={back} />
            </FormSafetyProvider>
          ),
        },
      ],
      { initialEntries: ['/app/organizations/' + org + '/members?location=' + organization.locationId] },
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
          downloadFile: unavailable,
          updateUser: unavailable,
          retryStartup: unavailable,
          async apiRequest<T>(
            path: string,
            options = {} as { signal?: AbortSignal; method?: string; body?: unknown },
          ) {
            if (path.split(/[/?]/)[2] !== org) return unavailable()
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

function Directory({ data, back }: { data: OrganizationSummary; back: () => void }) {
  const [params, setParams] = useSearchParams()
  const route = useLocation(),
    navigate = useNavigate()
  const request = params.get('request')
  const availability = params.get('availability')
  const scope = params.get('tab')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!route.pathname.endsWith('/members') && !request && !availability) {
      if (!route.pathname.endsWith('/schedule')) setNotice('Связанный раздел доступен на сайте Staffly.')
      navigate(-1)
    }
  }, [route.pathname, navigate, availability, request])
  return (
    <section className="team-app">
      <button
        className="team-return"
        onClick={() => {
          if (params.has('tab'))
            setParams((p) => {
              p.delete('tab')
              return p
            })
          else back()
        }}
      >
        ‹ {params.has('tab') ? 'Действующие' : 'Ещё'}
      </button>
      {notice && (
        <button className="team-notice" onClick={() => setNotice('')}>
          {notice} ×
        </button>
      )}
      {!canAccess(data, 'members.view') ? (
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
                <OrganizationMembers organization={data} mobile />
                <Suspense fallback={<p role="status">Загрузка…</p>}>
                  {availability && (
                    <Availability
                      organization={{ ...data, locationId: params.get('location') ?? data.locationId }}
                    />
                  )}
                  {request && (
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
