import { useLayoutEffect, useRef, type ReactNode } from 'react'
import Skeleton from './skeleton.tsx'
import './async-panel.scss'

function PendingPanel({ label, children }: { label: string; children?: ReactNode }) {
  return children
    ? <div className="async-panel__pending" role="status" aria-label={label}>{children}</div>
    : <Skeleton label={label} className="async-panel__pending" />
}

/** Keeps layout steady without showing stale rows under new filters. */
export default function AsyncPanel({ pending, identity = '', minHeight = 240, label = 'Загружаем раздел', className = '', pendingContent, children }: { pending: boolean; identity?: string; minHeight?: number; label?: string; className?: string; pendingContent?: ReactNode; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null), lastHeight = useRef(0)
  const paginationFocus = useRef<string | null>(null)
  useLayoutEffect(() => {
    const element = root.current, body = content.current
    if (!element || !body) return
    element.style.minHeight = `${pending ? Math.max(minHeight, lastHeight.current) : minHeight}px`
    if (pending) return
    if (paginationFocus.current && document.activeElement === document.body) {
      const button = Array.from(body.querySelectorAll<HTMLButtonElement>('.members-pagination button, .document-pagination button')).find(button => !button.disabled && button.textContent === paginationFocus.current)
      button?.focus({ preventScroll: true })
    }
    const nextHeight = Math.max(minHeight, body.getBoundingClientRect().height), previousHeight = lastHeight.current
    lastHeight.current = nextHeight
    const animations: Animation[] = []
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (previousHeight && Math.abs(previousHeight - nextHeight) > 1) animations.push(element.animate([{ height: `${previousHeight}px`, overflow: 'clip' }, { height: `${nextHeight}px`, overflow: 'clip' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' }))
    }
    const observer = new ResizeObserver(() => { lastHeight.current = Math.max(minHeight, body.getBoundingClientRect().height) })
    observer.observe(body)
    return () => { observer.disconnect(); animations.forEach(animation => animation.cancel()) }
  }, [pending, identity, minHeight])
  return <div ref={root} className={`async-panel ${className}`} style={{ minHeight }} aria-busy={pending} onFocusCapture={event => { const target = event.target as HTMLElement; paginationFocus.current = target.closest('.members-pagination, .document-pagination') ? target.textContent : null }}><div ref={content} className="async-panel__content">{pending ? <PendingPanel label={label}>{pendingContent}</PendingPanel> : children}</div></div>
}
