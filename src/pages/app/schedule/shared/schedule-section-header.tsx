import { Link, useLocation } from 'react-router-dom'
import PageHeading from '../../../../component/ui/page-heading/page-heading.tsx'
import type { ReactNode } from 'react'
import type { OrganizationSummary } from '../../../../app/organizations/types.ts'
import ScheduleTabs from './schedule-tabs.tsx'
import './schedule-section-header.scss'
export default function ScheduleSectionHeader({organization,title,description,children,showTools}:{organization:OrganizationSummary;title:string;description:string;children?:ReactNode;showTools?:boolean}) {
  const { pathname, search } = useLocation()
  const planning = /\/schedule\/(demand|drafts)\/?$/.test(pathname)
  const params = new URLSearchParams()
  if (organization.locationId) params.set('location', organization.locationId)
  const month = new URLSearchParams(search).get('month')
  if (month) params.set('month', month)
  return <div className="schedule-section-header"><PageHeading className="schedule-section-heading" title={title} description={description} actions={(children || planning) && <div className="schedule-section-actions">
    {planning && <Link className="app-secondary" to={`/app/organizations/${organization.id}/schedule?${params}`}>← К расписанию</Link>}
    {children}</div>}/><ScheduleTabs organization={organization} showTools={showTools} /></div>
}
