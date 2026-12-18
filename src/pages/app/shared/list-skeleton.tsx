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
        <span className="request-row__type"><Line /></span>
        <span className="request-row__period"><Line width={120} /></span>
        <span className="request-row__duration"><Line width={32} /></span>
        <span className="request-status"><Line width={66} /></span>
        <time><Line width={70} /></time>
        <span className="request-row__arrow" />
      </div>
    </div>
  </ListSkeleton>
}

function FolderSkeleton({ system = false, attachments = false }: { system?: boolean; attachments?: boolean }) {
  return <div className={system ? 'document-folder-row document-system-folder' : 'document-folder-row'}>
    <div className="document-folder-open">
      <span className="staffly-skeleton-shape" style={{ width: 28, height: 28, borderRadius: 5 }} />
      <span className="document-system-folder__name"><Line width={145} /><Line />{!attachments && <Line width={110} />}</span>
      {system && <span className="document-system-folder__label"><Line width={60} /></span>}
    </div>
    {!attachments && <Line width={24} />}
  </div>
}

export function DocumentsSkeleton({ root, requestFiles }: { root: boolean; requestFiles: boolean }) {
  const folders = root && <>
    <div className="document-folder-group document-folder-group--system">
      <h2>Системные папки</h2>
      {requestFiles && <FolderSkeleton system attachments />}
      <FolderSkeleton system />
    </div>
    <h2 className="document-group-divider">Папки и документы организации</h2>
    <FolderSkeleton />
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
