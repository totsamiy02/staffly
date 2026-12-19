import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSubscriptionDetails } from '../../../app/subscriptions/queries.ts'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import { featureLabels, featurePlans, plans, subscriptionActivation, type PlanFeature } from '../../../app/subscriptions/plans.ts'
import { SubscriptionContext, type PlanNotice } from '../../../app/subscriptions/context.ts'
import { requestErrorDetails } from '../../../app/auth/request-errors.ts'
import AnimatedOverlay from '../../../component/ui/modal/animated-overlay.tsx'
import DocumentDialog from '../../../component/ui/modal/document-dialog.tsx'
import './subscription-gate.scss'

const benefits: Record<PlanFeature, string> = {
  reports: 'Скачайте таблицу со сменами и часами сотрудников и передайте её бухгалтеру.',
  availability: 'Учитывайте удобные дни и часы сотрудников при составлении расписания.',
  customRoles: 'Создавайте роли для команды и выбирайте, какие действия разрешены в каждой точке.',
  planning: 'Сравнивайте потребность в сотрудниках с графиком и обсуждайте изменения до публикации.',
  timesheets: 'Сверяйте фактические часы со сменами и фиксируйте табель за период.',
  vacationBalances: 'Следите за остатками дней отпуска у каждого сотрудника.',
}

function ReportPreview() {
  return <div className="subscription-gate__preview" aria-hidden="true">
    <div><strong>Отчёт по сменам · Пример</strong>
      <span>Сотрудник<span>Смены</span><span>Часы</span></span>
      <span>Орлова А.<span>12</span><span>96</span></span>
      <span>Белов И.<span>10</span><span>80</span></span>
    </div>
    <b>X</b>
  </div>
}

type SubscriptionRefusal = PlanNotice & { organizationId: string; interactive?: boolean }

export default function SubscriptionProvider({ organization, children }: {
  organization: OrganizationSummary
  children: ReactNode
}) {
  const query = useSubscriptionDetails(organization.id)
  const navigate = useNavigate()
  const subscription = query.data?.subscription ?? organization.subscription
  const [notice, setNotice] = useState<PlanNotice | null>(null)
  const refetch = query.refetch

  function choose(plan = notice?.requiredPlan ?? (notice?.feature ? featurePlans[notice.feature] : undefined)) {
    setNotice(null)
    navigate(`/app/organizations/${organization.id}/settings?section=subscription${plan ? `&plan=${plan}` : ''}`)
  }

  useEffect(() => {
    function listener(event: Event) {
      const detail = (event as CustomEvent<SubscriptionRefusal>).detail
      if (detail.organizationId !== organization.id) return
      void refetch()
      // Focus/reconnect/background queries refresh access without interrupting
      // the user or reopening a tariff dialog that they already dismissed.
      if (!detail.interactive) return
      const storagePlan = detail.kind === 'storage'
        ? subscription?.effectivePlan === 'FREE' ? 'TEAM' : subscription?.effectivePlan === 'TEAM' ? 'BUSINESS' : null
        : undefined
      setNotice({ ...detail, requiredPlan: detail.requiredPlan ?? storagePlan })
    }
    window.addEventListener('staffly:subscription-required', listener)
    return () => window.removeEventListener('staffly:subscription-required', listener)
  }, [organization.id, refetch, subscription?.effectivePlan])

  const required = notice?.requiredPlan ?? (notice?.feature ? featurePlans[notice.feature] : null)
  const target = required ? plans[required] : null
  const owner = !!organization.owner
  const usage = query.data?.usage
  const exceeds = target && usage && (usage.members > target.members || usage.locations > target.locations || usage.storageBytes > target.storageBytes)
  const reports = notice?.feature === 'reports'

  const title = notice?.feature ? featureLabels[notice.feature]
    : notice?.kind === 'members' ? 'Больше места для команды'
    : notice?.kind === 'locations' ? 'Больше точек для бизнеса'
    : notice?.kind === 'storage' ? 'Больше места для файлов'
    : 'Продолжите работу с командой'

  return (
    <SubscriptionContext.Provider value={{
      pending: query.isPending,
      error: query.error,
      refresh: () => { void refetch() },
      subscription,
      usage: query.data?.usage,
      available: feature => !!subscription?.features.includes(feature),
      request: setNotice,
      choose,
    }}>
      {children}
      {notice && (
        <AnimatedOverlay variant="modal" onClose={() => setNotice(null)}>
          {close => (
            <DocumentDialog title={title} className="subscription-gate" onClose={close} headerContent={
              <header>
                {reports && <ReportPreview />}
                <button type="button" aria-label="Закрыть" onClick={close}>×</button>
                <div className="subscription-gate__caption">
                  {target && <strong>Тариф «{target.name}»</strong>}
                  <span>{organization.name}</span>
                </div>
                <h2>{reports ? 'Выгружайте отчёты в Excel' : title}</h2>
              </header>
            }>
              <p className="subscription-gate__description">
                {notice.feature ? benefits[notice.feature] : !notice.message && 'Выберите подходящий тариф в настройках организации.'}
                {notice.message && <> {requestErrorDetails(notice.message).message}</>}
              </p>
              {target && (
                <dl className="subscription-gate__limits" aria-label="Возможности тарифа">
                  <div><dt>Участники</dt><dd>До {target.members}</dd></div>
                  <div><dt>Точки</dt><dd>До {target.locations}</dd></div>
                  <div><dt>Хранилище</dt><dd>{target.storageLabel}</dd></div>
                </dl>
              )}
              {exceeds && <p>Организация превышает лимиты этого тарифа. Сравните доступные варианты.</p>}
              {!owner ? <p>Подключить тариф может владелец организации.</p>
                : target && !exceeds && !subscriptionActivation.paymentRequired && <p>Подключение без оплаты. Вы выберете тариф на следующем шаге.</p>}
              {notice.kind === 'storage' && (
                <button className="subscription-text-button" onClick={() => {
                  setNotice(null)
                  navigate(`/app/organizations/${organization.id}/documents?section=history`)
                }}>Управлять файлами</button>
              )}
              <footer>
                <button className="app-secondary" onClick={close}>Не сейчас</button>
                <button className="app-primary" onClick={() => {
                  if (exceeds || !owner) {
                    setNotice(null)
                    navigate(`/app/organizations/${organization.id}/settings?section=subscription`)
                  } else choose()
                }}>{exceeds ? 'Другие тарифы' : !owner ? 'Сравнить тарифы' : target ? `Посмотреть тариф «${target.name}»` : 'Перейти к тарифам'}</button>
              </footer>
            </DocumentDialog>
          )}
        </AnimatedOverlay>
      )}
    </SubscriptionContext.Provider>
  )
}
