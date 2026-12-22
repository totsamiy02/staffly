import { Link } from 'react-router-dom'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ToastContext, FloatingMessagesContext, type FloatingMessage } from './toast-context.ts'
import { enqueueMessage } from './message-queue.ts'
import './toast.scss'
import { useAuth } from '../../../app/auth/auth-context.tsx'
import RequestErrorMessage from '../request-error-message.tsx'
import { requestErrorDetails,type RequestFailure } from '../../../app/auth/request-errors.ts'
import { useHasOpenDialogs } from '../modal/dialog-focus.ts'

type Kind = 'success' | 'error' | 'info'
export default function ToastProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [queue, setQueue] = useState<FloatingMessage[]>([])
  const [phase, setPhase] = useState<'show' | 'closing' | 'gap'>('show')
  const [pageVisible, setPageVisible] = useState(document.visibilityState === 'visible')
  const [hovered, setHovered] = useState(false), [focused, setFocused] = useState(false)
  const sequence = useRef(0)
  const dialogOpen = useHasOpenDialogs()
  const [navigationOpen, setNavigationOpen] = useState(false)
  const active = dialogOpen || navigationOpen ? queue.find(message => !message.deferDuringDialog) : queue[0]
  const activeId = useRef<string | undefined>(undefined)
  const closingId = useRef<string | undefined>(undefined)
  activeId.current = active?.id
  const enqueue = useCallback((entry: FloatingMessage) => setQueue(current => enqueueMessage(current, entry)), [])
  const dismiss = useCallback((id: string) => {
    if (activeId.current === id) { closingId.current = id; setPhase('closing') }
    else setQueue(current => current.filter(item => item.id !== id))
  }, [])
  const remove = useCallback((id: string) => setQueue(current => current.filter(item => item.id !== id)), [])
  const duration = active?.duration, currentId = active?.id
  useEffect(() => { setQueue([]); setPhase('show') }, [user?.id])
  useEffect(() => { setHovered(false); setFocused(false) }, [currentId])
  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  useEffect(() => {
    if (!currentId || !pageVisible || hovered || focused || phase !== 'show') return
    const timer = window.setTimeout(() => dismiss(currentId), duration)
    return () => window.clearTimeout(timer)
  }, [currentId, duration, pageVisible, hovered, focused, phase, dismiss])
  useEffect(() => {
    if (phase === 'show') return
    const timer = window.setTimeout(() => {
      if (phase === 'closing') { const id = closingId.current; setPhase('gap'); setQueue(current => current.filter(item => item.id !== id)) }
      else setPhase('show')
    }, phase === 'closing' ? 180 : 800)
    return () => window.clearTimeout(timer)
  }, [phase])
  const toast = useCallback((message: string, kind: Kind = 'info', action?: { label: string; href: string }) => {
    const id = `toast:${++sequence.current}`
    enqueue({
      id,
      duration: kind === 'error' ? 12000 : 4000,
      className: `staffly-toast staffly-toast--${kind}`,
      content: <>
        <span className="staffly-toast__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            {kind === 'success' ? <path d="m8 12 2.5 2.5L16 9" /> : <>
              <path d={kind === 'error' ? 'M12 7.5v5' : 'M12 11v5'} />
              <circle cx="12" cy={kind === 'error' ? '16.5' : '7.5'} r=".6" fill="currentColor" stroke="none" />
            </>}
          </svg>
        </span>
        <div className="staffly-toast__body">
          {kind === 'error' ? <RequestErrorMessage error={message} /> : message}
          {action && <Link className="toast-action" to={action.href} onClick={() => dismiss(id)}>{action.label}</Link>}
        </div>
        <button type="button" className="staffly-toast__close" aria-label="Закрыть сообщение" onClick={() => dismiss(id)}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="m6 6 8 8M14 6l-8 8" />
          </svg>
        </button>
      </>
    })
  }, [enqueue, dismiss])
  useEffect(()=>{
    const timers=new Set<ReturnType<typeof setTimeout>>(),recent=new Map<string,number>()
    const failed=(event:Event)=>{
      // Every admin surface renders its own copyable error state. The fallback
      // is for older workspace forms and must not cover admin navigation.
      if(location.pathname.startsWith('/admin'))return
      const error=(event as CustomEvent<RequestFailure>).detail,{errorId}=requestErrorDetails(error)
      if(!errorId)return
      const timer=setTimeout(()=>{
        timers.delete(timer)
        // Existing forms keep their own errors. Supply a copyable reference when
        // an older screen replaces the server error with a static empty state.
        if([...document.querySelectorAll('.request-error-reference code')].some(node=>node.textContent===errorId))return
        const key=location.pathname+':'+(error.code??error.status??'ERROR'),now=Date.now()
        if(now-(recent.get(key)??0)<30_000)return
        if(recent.size>=30)recent.delete(recent.keys().next().value!)
        recent.set(key,now);toast(error.message,'error')
      },500)
      timers.add(timer)
    }
    window.addEventListener('staffly:request-failed',failed)
    return()=>{window.removeEventListener('staffly:request-failed',failed);for(const timer of timers)clearTimeout(timer)}
  },[toast,user?.id])
  return <ToastContext.Provider value={toast}><FloatingMessagesContext.Provider value={{ enqueue, dismiss, remove, setNavigationOpen }}>{children}{createPortal(<div className="staffly-notification-stack" role="region" aria-label="Уведомления">{active && phase !== 'gap' && <div key={active.id} className={`${active.className}${phase === 'closing' && closingId.current === active.id ? ' is-closing' : ''}`} role="status" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false) }}>{active.content}</div>}</div>, document.body)}</FloatingMessagesContext.Provider></ToastContext.Provider>
}
