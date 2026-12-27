// Runs before application scripts. Record layout instability during initial
// loading only. No user text, query strings or response bodies in reports.
export function observeLoading() {
  const trace = window.stafflyTrace = { shifts: [], loaders: [] }
  if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue
        trace.shifts.push({
          at: Math.round(entry.startTime), score: entry.value,
          targets: entry.sources.map(item => item.node?.classList?.[0] ?? item.node?.nodeName),
        })
      }
    }).observe({ type: 'layout-shift', buffered: true })
  }
  const seen = new WeakSet()
  const observer = new MutationObserver(() => {
    for (const node of document.querySelectorAll('.staffly-skeleton,.app-loading,[aria-busy=true]')) {
      if (seen.has(node)) continue
      seen.add(node)
      requestAnimationFrame(() => {
        const { x, y, width, height } = node.getBoundingClientRect()
        if (width && height) trace.loaders.push({ name: node.className, x, y, width, height })
      })
    }
  })
  observer.observe(document, { childList: true, subtree: true })
  trace.stop = () => observer.disconnect()
}

export async function collectLoading(page) {
  return page.evaluate(() => {
    const { shifts, loaders, stop } = window.stafflyTrace
    stop()
    const counts = new Map()
    for (const entry of performance.getEntriesByType('resource')) {
      const url = new URL(entry.name)
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) continue
      counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1)
    }
    const repeats = [...counts].filter(([, count]) => count > 1)
      .map(([url, count]) => ({ path: new URL(url).pathname.replace(/\/[a-z0-9-]{20,}/gi, '/:id'), count }))
    return { loaders, shifts, repeats, totalShift: shifts.reduce((sum, item) => sum + item.score, 0) }
  })
}
