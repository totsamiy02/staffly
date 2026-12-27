import { useId, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { activeSelector, fitTabs, menuItems } from './overflow.ts'
import './segmented-nav.scss'

type IndicatorGeometry = { width: number; height: number; transform: string }
const rememberedIndicators = new Map<string, IndicatorGeometry>()

/** Shared navigation for existing buttons and router links; selection stays with the caller. */
export default function SegmentedNav({ children, label, variant = 'segmented', className = '', continuityKey, wrap = false }: {
  children: ReactNode
  label: string
  variant?: 'segmented' | 'underline'
  className?: string
  continuityKey?: string
  wrap?: boolean
}) {
  const ref = useRef<HTMLElement>(null)
  const [indicator, setIndicator] = useState<CSSProperties>({ opacity: 0 })
  const panelId = useId()
  const popup = useRef<HTMLDivElement>(null)
  const [options, setOptions] = useState<HTMLElement[]>([])
  const measured = useRef(false)
  useLayoutEffect(() => {
    const nav = ref.current
    if (!nav) return
    let lastWidth = nav.clientWidth, lastHeight = nav.clientHeight
    const measure = (resizing = false) => {
      const active = fitTabs(nav, wrap)
      if (!active) { setIndicator({ opacity: 0 }); return }
      const next = { width: active.offsetWidth, height: variant === 'underline' ? 2 : active.offsetHeight, transform: `translate(${active.offsetLeft}px, ${active.offsetTop + (variant === 'underline' ? active.offsetHeight - 2 : 0)}px)`, opacity: 1, transition: measured.current && !resizing ? undefined : 'none' }
      if (!measured.current && continuityKey && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const previous = rememberedIndicators.get(continuityKey)
        if (previous && (previous.transform !== next.transform || previous.width !== next.width)) {
          nav.querySelector('.staffly-segmented__indicator')?.animate([{ ...previous, width: `${previous.width}px`, height: `${previous.height}px`, opacity: 1 }, { width: `${next.width}px`, height: `${next.height}px`, transform: next.transform, opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' })
        }
      }
      if (continuityKey) { rememberedIndicators.set(continuityKey, { width: next.width, height: next.height, transform: next.transform }); if (rememberedIndicators.size > 30) rememberedIndicators.delete(rememberedIndicators.keys().next().value!) }
      setIndicator(previous => previous.width === next.width && previous.height === next.height && previous.transform === next.transform && previous.opacity === next.opacity && previous.transition === next.transition ? previous : next)
      measured.current = true
    }
    measure()
    const refresh = () => {
      const resized = nav.clientWidth !== lastWidth || nav.clientHeight !== lastHeight
      lastWidth = nav.clientWidth
      lastHeight = nav.clientHeight
      if (resized) popup.current?.hidePopover()
      measure(resized)
    }
    let frame = 0
    const queueRefresh = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(refresh)
    }
    window.addEventListener('resize', queueRefresh)
    const observer = new ResizeObserver(queueRefresh)
    observer.observe(nav)
    if (nav.parentElement) observer.observe(nav.parentElement)
    const changes = new MutationObserver(records => {
      if (records.some(record => !popup.current?.contains(record.target))) refresh()
    })
    changes.observe(nav, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['class','aria-selected','aria-pressed','aria-current','disabled'] })
    document.fonts.addEventListener('loadingdone', refresh)
    return () => {
      window.removeEventListener('resize', queueRefresh)
      cancelAnimationFrame(frame)
      changes.disconnect()
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', refresh)
    }
  }, [children, continuityKey, variant, wrap])

  function openMenu() {
    const nav = ref.current, panel = popup.current
    if (!nav || !panel) return
    if (panel.matches(":popover-open")) return
    setOptions(menuItems(nav))
    const rect = nav.getBoundingClientRect()
    const width = Math.min(window.innerWidth - 24, Math.max(240, Math.min(rect.width, 370)))
    const above = window.innerHeight - rect.bottom < 210 && rect.top > window.innerHeight - rect.bottom
    Object.assign(panel.style, {
      width: width + 'px',
      left: Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width)) + 'px',
      top: above ? 'auto' : rect.bottom + 5 + 'px',
      bottom: above ? window.innerHeight - rect.top + 5 + 'px' : 'auto',
      maxHeight: Math.min(410, (above ? rect.top : window.innerHeight - rect.bottom) - 16) + 'px',
    })
    requestAnimationFrame(() => panel.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll:true }))
  }

  const classes = [
    'staffly-segmented',
    variant === 'underline' && 'staffly-segmented--underline',
    wrap && 'staffly-segmented--wrap',
    className,
  ].filter(Boolean).join(' ')

  return <nav ref={ref} className={classes} aria-label={label}>
    <span className="staffly-segmented__indicator" style={indicator} aria-hidden="true" />
    {children}
    <button hidden popoverTarget={panelId} type="button" data-nav-more="" aria-label={`Ещё — ${label}`} aria-expanded={options.length > 0} onClick={openMenu}>
      <span>Ещё</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <div id={panelId} ref={popup} popover="auto" className="staffly-tab-options" onToggle={event => {
      if (!event.currentTarget.matches(':popover-open')) setOptions([])
    }}>
      {options.map((tab,index) => <button key={index} type="button" disabled={tab.matches(':disabled,[aria-disabled=true]')}
        aria-pressed={tab.matches(activeSelector)} onClick={() => {
          popup.current?.hidePopover()
          ref.current?.querySelector<HTMLButtonElement>('[data-nav-more]')?.focus({ preventScroll:true })
          tab.click()
        }}>{tab.textContent || tab.ariaLabel}</button>)}
    </div>
  </nav>
}
