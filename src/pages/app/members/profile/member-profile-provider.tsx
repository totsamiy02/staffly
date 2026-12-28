import { useMemberProfileData } from '../../../../app/member-profile/queries.ts'
import { monthKeyInZone } from '../../../../app/schedule/date-utils.ts'
import ProfileSkeleton from './profile-skeleton.tsx'
import { lazy, Suspense, useState, useMemo, type ContextType, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { canAccess } from '../../../../app/access/catalog.ts'
import { MemberProfileContext } from '../../../../app/member-profile/context.tsx'
import type { ProfileSection } from '../../../../app/member-profile/types.ts'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
const MemberProfileDialog = lazy(() => import('./member-profile-dialog.tsx'))
type Selection = { memberId: string; locationId: string; section: ProfileSection }

// Start the same cached query while the profile module is downloading.
function LoadingProfile({ organization, selected,mobile }: { mobile:boolean; organization: OrganizationSummary; selected: Selection }) {
  useMemberProfileData(organization.id, selected.memberId, {
    month: monthKeyInZone(new Date(), organization.timezone), locationId: selected.locationId,
    section: selected.section === 'documents' ? 'overview' : selected.section,
    page: 1, kind: 'personal', requestState: 'all',
  },mobile)
  return <div className="schedule-modal member-profile-overlay">
    <div className="request-modal member-profile-dialog"><ProfileSkeleton /></div>
  </div>
}

export default function MemberProfileProvider({ organization, children,mobile=false }: { mobile?:boolean; organization: OrganizationSummary; children: ReactNode }) {
  const [selected, setSelected] = useState<Selection | null>(null)
  const context = useMemo<NonNullable<ContextType<typeof MemberProfileContext>>>(() => ({
    canOpen: id => id === organization.viewerMemberId || canAccess(organization, 'members.view') || !!organization.permissionLocations?.['members.view']?.length,
    open: (memberId, options) => setSelected({
      memberId,
      locationId: options?.locationId ?? organization.locationId!,
      section: options?.section ?? 'overview',
    }),
  }), [organization])
  return <MemberProfileContext.Provider value={context}>
    {children}
    {selected && createPortal(
      <Suspense fallback={<LoadingProfile mobile={mobile} organization={organization} selected={selected} />}>
        <MemberProfileDialog mobile={mobile}
          key={JSON.stringify([organization.id, selected.memberId, selected.locationId])}
          organization={organization}
          memberId={selected.memberId}
          initialLocationId={selected.locationId}
          initialSection={selected.section}
          onClose={() => setSelected(null)}
        />
      </Suspense>, document.body)}
  </MemberProfileContext.Provider>
}
