import { isSidebarCollapsed } from '../../app/workspace/sidebar.ts'
import type { PageSurface } from '../../app/route/page-surface.ts'

type SkeletonVariant = 'rows' | 'text' | 'cards' | 'page' | 'preview'

function Shapes({ variant }: { variant: SkeletonVariant }) {
  if (variant === 'cards') {
    return <div className="staffly-skeleton__cards" aria-hidden="true">
      {Array.from({ length: 3 }, (_, index) => <div key={index}>
        <span className="staffly-skeleton-shape" />
        <span className="staffly-skeleton-shape" />
        <span className="staffly-skeleton-shape" />
      </div>)}
    </div>
  }
  return <div className="staffly-skeleton__shapes" aria-hidden="true">
    <span className="staffly-skeleton-shape" />
    <span className="staffly-skeleton-shape" />
    <span className="staffly-skeleton-shape" />
    {variant === 'page' && <><span className="staffly-skeleton-shape" /><span className="staffly-skeleton-shape" /></>}
  </div>
}

export default function Skeleton({ label = 'Загрузка…', variant = 'rows', className = '' }: {
  label?: string
  variant?: SkeletonVariant
  className?: string
}) {
  return <div className={`staffly-skeleton staffly-skeleton--${variant} ${className}`} role="status" aria-label={label}>
    <Shapes variant={variant} />
  </div>
}

export function PageSkeleton({ surface = 'workspace', label = 'Загружаем страницу…', sidebar = false }: {
  surface?: PageSurface
  label?: string
  sidebar?: boolean
}) {
  const collapsed = sidebar && surface === 'workspace' && isSidebarCollapsed()
  return <main className={`app-loading staffly-page-skeleton staffly-page-skeleton--${surface}`} role="status" aria-label={label}>
    {sidebar && <div className="staffly-page-skeleton__header" aria-hidden="true">
      <span className="staffly-skeleton-shape" />
      <span className="staffly-skeleton-shape" />
    </div>}
    <div className={`staffly-page-skeleton__layout${sidebar ? ' has-sidebar' : ''}${collapsed ? ' is-collapsed' : ''}`}>
      {sidebar && <aside aria-hidden="true"><Shapes variant="rows" /></aside>}
      <div className="staffly-skeleton staffly-skeleton--page">
        <Shapes variant="page" />
      </div>
    </div>
  </main>
}
