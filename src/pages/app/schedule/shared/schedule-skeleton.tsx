import './schedule-skeleton.scss'

function Shapes({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => <span className="staffly-skeleton-shape" key={i} />)
}

export default function ScheduleSkeleton({ view }: { view: 'draft' | 'demand' | 'sheet' }) {
  const label = view === 'draft' ? 'Загружаем предварительный график…' : view === 'sheet' ? 'Загружаем табель…' : undefined
  const layout = view === 'draft' ? 'draft-month-workspace' : view === 'sheet' ? 'member-review' : 'demand-workspace demand-workspace--unified'
  const rows = <section className="planning-card schedule-placeholder__rows"><Shapes count={6} /></section>
  return <div className="schedule-placeholder" role={label ? 'status' : undefined} aria-label={label}>
    {view !== 'demand' && <div className="schedule-placeholder__bars"><Shapes count={view === 'draft' ? 3 : 2} /></div>}
    <div className={layout} aria-hidden="true">
      {view === 'sheet' && rows}
      <section className="planning-card schedule-placeholder__month">
        <Shapes count={1} />
        <div><Shapes count={35} /></div>
      </section>
      {view !== 'sheet' && rows}
    </div>
  </div>
}
