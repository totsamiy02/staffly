import Skeleton from '../../../component/ui/skeleton.tsx'
import { RequestErrorState } from '../../../component/ui/request-error-message.tsx'
import { useState, type ReactNode } from 'react'
import FeaturePreview from './feature-preview.tsx'
import { Link, useLocation } from 'react-router-dom'
import type { OrganizationSummary } from '../../../app/organizations/types.ts'
import { featureLabels, featurePlans, type PlanFeature } from '../../../app/subscriptions/plans.ts'
import { useSubscription } from '../../../app/subscriptions/context.ts'
import { canAccess } from '../../../app/access/catalog.ts'
import { LockBadge } from './plan-ui.tsx'
export default function PlanFeatureBoundary({ organization, feature, children }: { organization: OrganizationSummary; feature: PlanFeature; children: ReactNode }) {
  const discussion = useLocation().pathname.endsWith('/drafts')
  const subscription = useSubscription(), [opened, setOpened] = useState(false)
  // Published discussions also admit individual recipients without manager
  // permissions. The page/API checks their access to the particular draft.
  if (subscription.pending) return <Skeleton label="Проверяем доступ…" variant="page" className="route-loading" />
  if (subscription.error) return <RequestErrorState error={subscription.error} onRetry={() => subscription.refresh?.()} />
  if (subscription.available(feature)) return children
  const permitted = feature === 'reports' ? canAccess(organization, 'reports.preview') || canAccess(organization, 'reports.export') : feature === 'customRoles' ? !!organization.owner : canAccess(organization, 'coverage.view') || canAccess(organization, 'drafts.view')
  if (!permitted) return <div className="app-state"><h2>Раздел недоступен</h2><p>Обратитесь к администратору организации.</p></div>
  return <section className="app-state"><FeaturePreview feature={feature} discussion={discussion} /><LockBadge plan={featurePlans[feature]} /><h2>{featureLabels[feature]}</h2><p>Эта возможность доступна на платном тарифе для организации «{organization.name}».</p><button className="app-primary" onClick={() => { setOpened(true); subscription.request({ feature, discussion }) }}>{opened ? 'Посмотреть условия' : 'Открыть возможности тарифа'}</button><Link className="app-secondary" to={`/app/organizations/${organization.id}/schedule`}>Вернуться к расписанию</Link></section>
}
