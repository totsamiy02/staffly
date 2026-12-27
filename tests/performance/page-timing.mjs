import assert from 'node:assert/strict'

// Run in Chrome. A second frame allows the browser to paint the matching content.
function observeContent(selector) {
  const started = performance.now()
  const state = window.__contentTiming = { started, selector }
  function frame() {
    const node = document.querySelector(selector)
    if (node?.getClientRects().length && !node.closest('[aria-busy="true"]') &&
        !document.querySelector('.app-loading,.route-loading')) {
      if (state.matched) {
        state.visible = performance.now()
        return
      }
      state.matched = true
    } else state.matched = false
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

export function contentObserver(name, tab) {
  const selectors = {
    auth: '.auth__panel form input',
    organizations: '.organization-card__link',
    requests: tab === 'incoming' ? '.request-table-item .request-row' : '.requests-empty',
    schedule: '.schedule-workspace__main',
    shiftForm: '.schedule-shift-dialog .shift-form__fields',
    employees: '.members-table [role="row"] .member-summary',
    documents: '.document-folder-row .document-folder-open',
  }
  assert(selectors[name], 'Missing page readiness selector: ' + name)
  return '(' + observeContent.toString() + ')(' + JSON.stringify(selectors[name]) + ')'
}

async function evaluate(cdp, expression) {
  const { result, exceptionDetails } = await cdp.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  assert(!exceptionDetails, exceptionDetails?.exception?.description ?? exceptionDetails?.text)
  return result.value
}

export async function pageTiming(cdp, cold = true) {
  const { visible, started, resources } = await evaluate(cdp, `({
    ...window.__contentTiming,
    resources: performance.getEntriesByType('resource').map(e => ({
      path: new URL(e.name).pathname, start: e.startTime, end: e.responseEnd, bytes: e.transferSize
    }))
  })`)
  assert(visible, 'Page content never appeared')
  const start = cold ? 0 : started
  const requests = resources.filter(r => r.start >= start && r.start <= visible)
  const api = requests.filter(r => r.path.startsWith('/api/')).map(r => ({
    path: r.path.replace(/[a-f0-9-]{36}/gi, ':id'), startMs: Math.round(r.start - start), durationMs: Math.round(r.end - r.start),
  }))
  return {
    visibleMs: Math.round(visible - start), api,
    jsBytes: requests.filter(r => r.path.endsWith('.js')).reduce((n, r) => n + r.bytes, 0),
    largest: requests.toSorted((a, b) => b.bytes - a.bytes).slice(0, 5),
  }
}

export async function measureNavigation(cdp) {
  const results = []
  for (const name of ['schedule', 'employees']) {
    if (name === 'employees') await evaluate(cdp, "document.querySelector('.workspace-mobile-more summary')?.click()")
    await evaluate(cdp, `(async () => {
      const selector = 'a[href*="/${name}"]'
      for (let i=0; i<120; i++) {
        const link = [...document.querySelectorAll(selector)].find(a => a.getClientRects().length && new URL(a.href).pathname.endsWith('/${name}'))
        if (link) {
          ${contentObserver(name)};
          link.click()
          return
        }
        await new Promise(requestAnimationFrame)
      }
      throw Error('Missing link: ${name}')
    })()`)
    await waitForContent(cdp, name)
    results.push({ name, ...await pageTiming(cdp, false) })
  }
  return results
}

async function waitForContent(cdp, name) {
  await evaluate(cdp, `new Promise((resolve, reject) => {
    const deadline = performance.now() + 20000
    function frame() {
      if (window.__contentTiming?.visible && location.pathname.endsWith('/${name}')) return resolve(true)
      if (performance.now() > deadline) return reject(Error('Content timeout: ${name}'))
      requestAnimationFrame(frame)
    }
    frame()
  })`)
}

export async function measureShiftForm(cdp) {
  await evaluate(cdp, `(() => {
    const button = Array.from(document.querySelectorAll('.schedule-page button'))
      .find(node => node.getClientRects().length && node.innerText.trim() === 'Добавить смену')
    if (!button) { throw Error('Missing add shift action') }
    ${contentObserver('shiftForm')};
    button.click()
  })()`)
  await waitForContent(cdp, 'schedule')
  assert(await evaluate(cdp, "!!document.querySelector('.schedule-shift-dialog .shift-form__fields')?.getClientRects().length"), 'Shift form not visible')
  return pageTiming(cdp, false)
}
