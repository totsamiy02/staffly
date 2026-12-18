import { lazy, Suspense } from 'react'
import { useParams } from 'react-router-dom'
import { useLocations, useOrganization } from '../../../app/organizations/queries.ts'
import { PageSkeleton } from '../../../component/ui/skeleton.tsx'

const OrganizationLayout = lazy(() => import('./organization-layout.tsx'))

// Mounted by ProtectedRoute. Keep the query observers outside the lazy shell
// so the first render starts both reads while its JS and styles are in flight.
export default function OrganizationRoute() {
  const { organizationId } = useParams()
  const query = useOrganization(organizationId)
  const locations = useLocations(organizationId)
  return <Suspense fallback={<PageSkeleton sidebar />}>
    <OrganizationLayout query={query} locations={locations} />
  </Suspense>
}
