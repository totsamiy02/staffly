import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { anchorTarget, cancelPageAnchorScroll, scrollToPageAnchor } from './page-anchor.ts'

export default function RouteAccessibility() {
  const { pathname, search, hash, key, state } = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const previous = useRef<string | null>(null)
  const clickedHash = useRef<string | null>(null)

  useEffect(() => {
    function followAnchor(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return
      const link = event.target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return
      const current = window.location
      if (link.origin !== current.origin || link.pathname !== current.pathname || link.search !== current.search) return
      const target = anchorTarget(link.hash)
      if (!target) return
      event.preventDefault()
      if (link.hash !== current.hash && !link.matches('.skip-content,.guide-skip')) {
        clickedHash.current = link.hash
        navigate({ pathname, search, hash: link.hash }, { state, preventScrollReset: true })
      }
      scrollToPageAnchor(target)
    }
    document.addEventListener('click', followAnchor, true)
    return () => document.removeEventListener('click', followAnchor, true)
  }, [navigate, pathname, search, state])

  useEffect(() => () => cancelPageAnchorScroll(), [pathname, search])
  useEffect(() => {
    const handledClick = clickedHash.current === hash && navigationType === 'PUSH'
    clickedHash.current = null
    if (!hash || handledClick || pathname === '/guide' || pathname.startsWith('/guide/')) return
    let frame = 0, active = true
    const jump = () => { if (active) anchorTarget(hash)?.scrollIntoView({ block: 'start', behavior: 'instant' }) }
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(jump) }
    const observer = new MutationObserver(schedule)
    observer.observe(document.getElementById('root')!, { childList: true, subtree: true })
    const stop = () => { active = false; observer.disconnect(); cancelAnimationFrame(frame) }
    for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) document.addEventListener(event, stop, { capture: true, passive: true })
    schedule(); void document.fonts.ready.then(schedule)
    const timeout = setTimeout(stop, 15000)
    return () => { stop(); clearTimeout(timeout); for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) document.removeEventListener(event, stop, true) }
  }, [pathname, hash, key, navigationType])
  useEffect(() => {
    const moveFocus = previous.current !== null && previous.current !== pathname
    previous.current = pathname
    if (pathname === '/guide' || pathname.startsWith('/guide/')) return
    let focused = false
    const attach = () => {
      const main = document.querySelector<HTMLElement>('main')
      if (!main || main.matches('.route-loading,.app-loading') || main.querySelector('.route-loading,.app-loading')) return
      main.id ||= 'main-content'; main.tabIndex = -1
      if (moveFocus && !focused) { focused = true; main.focus({ preventScroll: true }); if (!location.hash) window.scrollTo({ top: 0, left: 0, behavior: 'instant' }) }
    }
    attach()
    const observer = new MutationObserver(attach)
    observer.observe(document.getElementById('root')!, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [pathname])
  if (pathname === '/guide' || pathname.startsWith('/guide/')) return null
  return <a className="skip-content" href="#main-content">К основному содержимому</a>
}
