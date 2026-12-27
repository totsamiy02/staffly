export function anchorTarget(hash: string) {
  if (!hash) return null
  try { return document.getElementById(decodeURIComponent(hash.slice(1))) }
  catch { return null }
}

const interruptionEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate'] as const
let cancelScroll: (() => void) | undefined

export function cancelPageAnchorScroll() {
  cancelScroll?.()
}

export function scrollToPageAnchor(target: HTMLElement) {
  cancelPageAnchorScroll()
  if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1
  target.focus({ preventScroll: true })
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    target.scrollIntoView({ block: 'start', behavior: 'instant' })
    return
  }

  const root = document.scrollingElement ?? document.documentElement
  const cssPixels = (value: string) => Number.parseFloat(value) || 0
  const offset = cssPixels(getComputedStyle(target).scrollMarginTop) + cssPixels(getComputedStyle(root).scrollPaddingTop)
  const start = window.scrollY
  const destination = () => Math.min(root.scrollHeight - root.clientHeight, Math.max(0, window.scrollY + target.getBoundingClientRect().top - offset))
  const distance = Math.abs(destination() - start)
  const duration = Math.min(850, 420 + distance * .25)
  let frame = 0
  let started: number | undefined
  function stop() {
    cancelAnimationFrame(frame)
    for (const event of interruptionEvents) window.removeEventListener(event, stop, true)
    cancelScroll = undefined
  }
  function advance(now: number) {
    if (!target.isConnected) { stop(); return }
    started ??= now
    const progress = Math.min(1, (now - started) / duration)
    const eased = progress * progress * (3 - 2 * progress)
    window.scrollTo({ top: start + (destination() - start) * eased, behavior: 'instant' })
    if (progress === 1) stop()
    else frame = requestAnimationFrame(advance)
  }
  if (distance < 1) return
  cancelScroll = stop
  for (const event of interruptionEvents) window.addEventListener(event, stop, { capture: true, passive: true })
  frame = requestAnimationFrame(advance)
}
