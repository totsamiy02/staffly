const itemSelector = ':scope > :is(a,button):not([data-nav-more])'
export const activeSelector = '.active,[aria-selected=true],[aria-pressed=true],[aria-current=page]'

// Measure the rendered controls, including conditional links, badges and lock icons.
// Keep the original route handlers and permission checks on their source controls.
export function fitTabs(nav: HTMLElement, wrap: boolean) {
  const tabs = Array.from(nav.querySelectorAll<HTMLElement>(itemSelector))
  const more = nav.querySelector<HTMLButtonElement>('[data-nav-more]')!
  const active = tabs.find(tab => tab.matches(activeSelector))
  nav.removeAttribute('data-single')
  nav.removeAttribute('data-dense')
  nav.toggleAttribute('data-many', tabs.length >= 5)
  more.hidden = true
  for (const tab of tabs) tab.removeAttribute('data-overflow')
  if (!nav.clientWidth) return
  if (wrap) return active
  // The animated indicator can still occupy the previous viewport's width.
  const fits = () => {
    const last = more.hidden ? tabs.at(-1) : more
    return !last || last.offsetLeft + last.offsetWidth <= nav.clientWidth - nav.clientLeft + 1
  }
  if (!fits()) nav.setAttribute('data-dense','')
  if (!fits()) {
    more.hidden = false
    let visible = tabs.length
    for (const tab of [...tabs].reverse()) {
      if (fits()) break
      if (tab === active) continue
      tab.setAttribute('data-overflow','')
      visible--
    }
    if (visible < 2) {
      nav.setAttribute('data-single','')
      for (const tab of tabs) tab.toggleAttribute('data-overflow', tab !== active)
      more.setAttribute('aria-label', [nav.ariaLabel, active?.textContent].filter(Boolean).join(' — '))
    } else more.setAttribute('aria-label', 'Ещё — ' + nav.ariaLabel)
  }
  return active
}

export function menuItems(nav: HTMLElement) {
  return Array.from(nav.querySelectorAll<HTMLElement>(itemSelector))
    .filter(tab => nav.hasAttribute('data-single') || tab.hasAttribute('data-overflow'))
}
