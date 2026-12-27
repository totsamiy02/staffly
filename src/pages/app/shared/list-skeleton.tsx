import { FolderContent, SystemFolderGroup } from '../documents/folder-layout.tsx'
import { Fragment, type ReactNode } from 'react'

function Line({ width = 90 }: { width?: number }) {
  return <span className="staffly-skeleton-shape list-placeholder-line" style={{ maxWidth: width }} />
}

function Identity({ size }: { size: number }) {
  return <span className="list-placeholder-identity">
    <span className="staffly-skeleton-shape" style={{ width: size, height: size }} />
    <span><Line width={130} /><Line /></span>
  </span>
}

function ListSkeleton({ list, header, columns, folders, children }: {
  list: string
  header: string
  folders?: ReactNode
  columns: number
  children: ReactNode
}) {
  return <div className={list} inert aria-hidden="true">
    {folders}
    <div className={header}>
      {Array.from({ length: columns }, (_, index) => <span key={index}><Line width={64} /></span>)}
    </div>
    {Array.from({ length: 4 }, (_, index) => <Fragment key={index}>{children}</Fragment>)}
  </div>
}

export function MembersSkeleton() {
  return <ListSkeleton list="members-table" header="members-table-head" columns={5}>
    <div className="member-row">
      <div className="member-summary"><Identity size={40} /></div>
      <div data-label=""><Line /></div>
      <div data-label=""><Line /></div>
      <div data-label=""><Line width={74} /></div>
      <div className="member-actions-host"><Line width={20} /></div>
    </div>
  </ListSkeleton>
}

export function RequestsSkeleton() {
  return <ListSkeleton list="requests-list" header="request-table-header" columns={7}>
    <div className="request-table-item">
      <div className="request-card request-row">
        <span className="request-row__person"><Identity size={32} /></span>
        <span className="request-row__type"><Line width={78} /><Line width={185} /></span>
        <span className="request-row__period"><Line width={90} /><Line width={205} /><Line width={155} /></span>
        <span className="request-row__duration"><Line width={32} /></span>
        <span className="request-status"><Line width={100} /></span>
        <time><Line width={70} /></time>
        <span className="request-row__arrow" />
      </div>
    </div>
  </ListSkeleton>
}

function FolderSkeleton({ kind = 'folder' }: { kind?: 'folder' | 'attachments' | 'employees' }) {
  // Let the same type and available width wrap known titles, even before data arrives.
  const title = kind === 'employees' ? 'Документы сотрудников' : kind === 'attachments' ? 'Вложения заявок' : 'Главная'
  return <div className={'document-folder-row' + (kind === 'folder' ? '' : ' document-system-folder')}>
    <button className="document-folder-open" type="button" disabled>
      <span className="staffly-skeleton-shape" style={{ width: 38, height: 38, borderRadius: 10, flex: 'none' }} />
      <FolderContent title={<span className="staffly-skeleton-shape folder-placeholder-title">{title}</span>}
        access={kind === 'attachments' ? <span><Line width={110} /></span> :
          <span className="document-access-badge"><span><Line width={110} /></span></span>}
        count={<Line />} />
    </button>
    {kind !== 'attachments' && <span className="document-actions-menu"><Line width={20} /></span>}
  </div>
}

export function DocumentsSkeleton({ root, requestFiles }: { root: boolean; requestFiles: boolean }) {
  const folders = root && <>
    <h2 className="document-group-divider">Папки и документы организации</h2>
    <FolderSkeleton />
    <SystemFolderGroup>
      {requestFiles && <FolderSkeleton kind="attachments" />}
      <FolderSkeleton kind="employees" />
    </SystemFolderGroup>
  </>
  return <ListSkeleton folders={folders} list="document-list" header="document-list-columns" columns={5}>
    <div className="document-row document-row--columns">
      <div className="document-row__identity"><Identity size={42} /></div>
      <div className="document-row__access"><Line /></div>
      <div className="document-row__ack"><Line width={110} /></div>
      <time><Line width={70} /></time>
      <div className="document-actions-menu"><Line width={20} /></div>
    </div>
  </ListSkeleton>
}
