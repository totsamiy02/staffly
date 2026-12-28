import type { OrganizationSummary } from '../../../app/organizations/types'
import { plans } from '../../../app/subscriptions/plans'
import RoleBadge from '../../../component/ui/role-badge/role-badge'
import { Picture } from '../../components/Images'

export function OrganizationCard({ org }: { org: OrganizationSummary }) {
  const count = org.memberCount

  const plan = org.subscription?.effectivePlan
  const until = org.subscription?.validUntil
  return (
    <article className="orgrow">
      <span className={'orglogo' + (org.createdByViewer ? '' : ' blue')}>
        <Picture url={org.logoUrl} fallback={org.name.slice(0, 1).toUpperCase()} />
      </span>
      <div>
        <strong>{org.name}</strong>
        <small>
          {org.industry && org.industry + ' · '}
          {count} чел.
        </small>
        <div className="tags">
          <RoleBadge role={org.role} />
          {plan && <b className={plan === 'BUSINESS' ? 'plan' : ''}>{plans[plan].name}</b>}
        </div>
        {org.service?.state === 'SUSPENDED' ? (
          <small>Работа приостановлена</small>
        ) : (
          until && <small>До {new Date(until).toLocaleDateString('ru-RU')}</small>
        )}
      </div>
    </article>
  )
}
