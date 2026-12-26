import assert from 'node:assert/strict'

// Run on a resizable desktop context. Touch contexts have their own viewport tests.
export async function checkScheduleLayout(page, label) {
  const initial = page.viewportSize()
  try {
    for (const width of [320,360,390,480,600,768,820,1024,1280,1440,1600,1920,2560]) {
      await page.setViewportSize({width,height:width < 600 ? 740 : 960})
      // ResizeObserver measures the active tab, then React commits the indicator.
      // Verify alignment rather than assuming a fixed number of animation frames.
      await page.evaluate(() => document.fonts.ready.then(() => true))
      const problems = await page.evaluate(async () => {
        // The responsive sidebar changes the content width independently
        // of the viewport. Sample after both it and the marker settle.
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
        const nav = document.querySelector('.schedule-module-tabs')
        const marker = nav?.querySelector('.staffly-segmented__indicator')
        const active = nav?.querySelector('.active, [aria-selected=true], [aria-pressed=true]')
        if (!nav || !marker || !active) return ['missing active schedule tab']
        let stable = 0, last = ''
        const start = performance.now()
        while (performance.now()-start < 3000) {
          await frame()
          const a = active.getBoundingClientRect(), b = marker.getBoundingClientRect()
          const bounds = JSON.stringify(nav.getBoundingClientRect())
          const aligned = ['left','top','width','height'].every(key => Math.abs(a[key]-b[key])<=1)
          stable = aligned && bounds===last && nav.scrollWidth<=nav.clientWidth+2 ? stable+1 : 0
          if (stable >= 3) break
          last = bounds
        }
        if (stable < 3) return ['unstable schedule tabs', last, ...[...nav.children].map(el =>
          [el.className,el.offsetLeft,el.offsetWidth,el.getBoundingClientRect().right])]
        const issues = []
        const root = document.documentElement
        if (root.scrollWidth > root.clientWidth + 1) issues.push('page overflow')
        for (const el of document.querySelectorAll([
          '.schedule-module-tabs', '.schedule-module-tabs > a', '.schedule-module-tabs > button',
          '.planning-month__grid', '.planning-month__grid > .staffly-action-surface',
          '.week-toggle', '.forecast-slot', '.period-archive', '.timesheet-version',
          '.sheet-days button', '.timesheet-actions', '.timesheet-metrics', '.sheet-heading',
          '.draft-command', '.plan-actions', '.staffing-week',
        ].join(','))) {
          if (!el.clientWidth) continue
          if (el.scrollWidth>el.clientWidth+2) issues.push(el.className+' overflow '+(el.scrollWidth-el.clientWidth))
        }
        for(const row of document.querySelectorAll('.schedule-module-tabs, .draft-command, .week-toggle, .timesheet-actions, .plan-actions')) {
          const controls = [...row.querySelectorAll('button,a,label')].filter(el=>el.offsetWidth)
          for(const [index,el] of controls.entries()) {
            const a = el.getBoundingClientRect()
            for(const other of controls.slice(index+1)) {
              if (el.contains(other)) continue
              const b = other.getBoundingClientRect()
              if (Math.min(a.right,b.right)>Math.max(a.left,b.left)+1 &&
                  Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1) issues.push(row.className+' overlapping controls')
            }
          }
        }
        return issues
      })
      assert.deepEqual(problems, [], label+' at '+width+'px: '+problems.join(', '))
    }
  } finally {
    await page.setViewportSize(initial)
  }
}
