import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BlackButton, WhiteButton } from '../ui/btn/button.tsx'
import Modal from '../ui/modal/modal.tsx'
import { cookieChoiceKey, hasCurrentCookieChoice, necessaryCookieChoice } from './cookie-choice.ts'
import './cookie-consent.scss'

function readChoice() {
  try { return hasCurrentCookieChoice(localStorage.getItem(cookieChoiceKey)) }
  catch { return false }
}

function CookieIcon() {
  return <span className="cookie-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5 5.2 5.2 0 0 1-3.6-2.1 4.1 4.1 0 0 1-4.9-6.4Z" />
      <path d="M8.2 11.5h.01m3.3 4.3h.01m-4.2.4h.01m6.8-3.7h.01" strokeWidth="2.2" />
    </svg>
  </span>
}

export default function CookieConsent({ settings, open, close }: { settings: boolean; open: () => void; close: () => void }) {
  const { pathname } = useLocation()
  const [decided, setDecided] = useState(readChoice)
  const banner = useRef<HTMLElement>(null)
  const showBanner = !decided && pathname.replace(/\/$/, '') !== '/cookie-policy'
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === cookieChoiceKey || event.key === null) setDecided(readChoice())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  useLayoutEffect(() => {
    const panel = banner.current
    if (!showBanner || !panel) return
    const root = document.documentElement
    const updateSpace = () => {
      const gap = Number.parseFloat(getComputedStyle(panel).insetBlockEnd) || 0
      root.style.setProperty('--cookie-panel-space', `${panel.offsetHeight + gap + 8}px`)
    }
    let frame = 0
    const revealFocus = (event: FocusEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement) || panel.contains(target) || !target.matches(':focus-visible')) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (document.activeElement !== target || panel.classList.contains('cookie-panel--behind-dialog')) return
        const element = target.getBoundingClientRect()
        const overlay = panel.getBoundingClientRect()
        if (element.bottom > overlay.top && element.top < overlay.bottom && element.left < overlay.right && element.right > overlay.left) {
          target.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'instant' })
        }
      })
    }
    const observer = new ResizeObserver(updateSpace)
    observer.observe(panel)
    updateSpace()
    document.addEventListener('focusin', revealFocus)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      root.style.removeProperty('--cookie-panel-space')
      document.removeEventListener('focusin', revealFocus)
    }
  }, [showBanner])

  function save() {
    try { localStorage.setItem(cookieChoiceKey, JSON.stringify(necessaryCookieChoice())) }
    catch { /* The choice still applies on this page. */ }
    close()
    setDecided(true)
  }

  return <>
    {showBanner && <section ref={banner} className={settings ? 'cookie-panel cookie-panel--behind-dialog' : 'cookie-panel'} aria-labelledby="cookie-title">
      <CookieIcon />
      <div className="cookie-panel__copy">
        <h2 id="cookie-title">Cookie и настройки</h2>
        <p>Staffly использует cookie для входа и сохранения настроек.</p>
      </div>
      <div className="cookie-panel__actions">
        <BlackButton onClick={save}>Только необходимые</BlackButton>
        <WhiteButton onClick={open}>Настроить cookie</WhiteButton>
      </div>
      <Link className="cookie-panel__policy" to="/cookie-policy">Политика cookie</Link>
    </section>}
    <Modal
      isOpen={settings}
      className="cookie-dialog"
      title="Настройки cookie"
      description="Эти настройки можно открыть в подвале сайта в любое время."
      icon={<CookieIcon />}
      onClose={close}
      actions={<>
        <WhiteButton onClick={close}>Отмена</WhiteButton>
        <BlackButton onClick={save}>Сохранить</BlackButton>
      </>}
    >
      <ul className="cookie-dialog__categories">
        <li><div><h3>Необходимые</h3><span>Вход, защита сеанса и хранение настроек.</span></div><p className="cookie-dialog__status">Всегда включены</p></li>
        <li><div><h3>Аналитические</h3><span>Для статистики пользования сайтом.</span></div><p className="cookie-dialog__status">Выключены</p></li>
        <li><div><h3>Рекламные</h3><span>Для показа персонализированной рекламы.</span></div><p className="cookie-dialog__status">Выключены</p></li>
      </ul>
      <Link to="/cookie-policy" target="_blank" rel="noopener">Читать политику cookie</Link>
    </Modal>
  </>
}
