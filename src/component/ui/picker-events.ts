import { useEffect, type RefObject } from 'react'

type ElementRef = RefObject<HTMLElement | null>

export function usePickerDismissal(open: boolean, panelId: string, host: ElementRef, popup: ElementRef, setOpen: (open: boolean) => void) {
  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      const target = event.target as Node
      if (!host.current?.contains(target) && !popup.current?.contains(target)) setOpen(false)
    }
    function otherOpened(event: Event) {
      if ((event as CustomEvent<string>).detail !== panelId) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('staffly:popover-open', otherOpened)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('staffly:popover-open', otherOpened)
    }
  }, [open, panelId, host, popup, setOpen])
}

export function observePickerPosition(trigger: ElementRef, popup: ElementRef, position: () => void) {
  position()
  const observer = new ResizeObserver(position)
  if (trigger.current) observer.observe(trigger.current)
  function scroll(event: Event) {
    if (!popup.current?.contains(event.target as Node)) position()
  }
  window.addEventListener('resize', position)
  window.addEventListener('scroll', scroll, true)
  return () => {
    observer.disconnect()
    window.removeEventListener('resize', position)
    window.removeEventListener('scroll', scroll, true)
  }
}
