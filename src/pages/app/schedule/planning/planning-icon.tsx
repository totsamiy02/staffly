export default function PlanningIcon({name}:{name:'people'|'coverage'}) {
  return <svg className="planning-icon" viewBox="0 0 24 24" aria-hidden="true">{name==='coverage'?<><path d="M4 3v17h17M8 15v-4m5 4V6m5 9v-6"/><path d="m7 6 4-3 4 1 5-2"/></>:<><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/></>}</svg>
}

const actions = {
  stop: 'M5 5h14v14H5z',
  repeat: 'M3 11V8a2 2 0 0 1 2-2h15l-3-3m3 3-3 3M21 13v3a2 2 0 0 1-2 2H4l3 3m-3-3 3-3',
  history: 'M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v5l3 2',
  add: 'M12 5v14M5 12h14',
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
  edit: 'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  remove: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  reset: 'M3 5v6h6M3 11a9 9 0 1 1 2 7',
  save: 'M4 12l5 5L20 6',
}
export function ActionIcon({name}:{name:keyof typeof actions}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={actions[name]}/></svg>
}
