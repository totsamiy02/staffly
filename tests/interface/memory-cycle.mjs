import assert from 'node:assert/strict'

// Sample the same SPA document and the same route after collection. A reload
// would wipe retained listeners and make the result meaningless.
export async function memoryCycle(page, root, settle, cycles = 30) {
  assert(Number.isInteger(cycles) && cycles >= 5 && cycles <= 500 && cycles % 5 === 0,
    'Use a multiple of 5 between 5 and 500 for --memory-cycles')
  const cdp = await page.context().newCDPSession(page)
  const samples = []
  try {
    await page.goto(root + '/employees')
    await settle(page)
    const start = await page.evaluate(() => performance.timeOrigin)
    for (let cycle = 1; cycle <= cycles; cycle++) {
      for (const [label, route] of [['Расписание', '/schedule'], ['Сотрудники', '/employees']]) {
        await page.getByRole('link', { name: label, exact: true }).first().click()
        await page.waitForURL(url => url.pathname === new URL(root + route).pathname)
        await settle(page)
      }
      if (cycle % 5) continue
      assert.equal(await page.evaluate(() => performance.timeOrigin), start)
      await cdp.send('HeapProfiler.collectGarbage')
      const { usedSize } = await cdp.send('Runtime.getHeapUsage')
      const liveNodes = await page.evaluate(() => document.getElementsByTagName('*').length)
      const headTextNodes = await page.evaluate(() => Array.from(document.head.childNodes)
        .filter(node => node.nodeType === Node.TEXT_NODE).length)
      samples.push({ cycle, usedSize, liveNodes, headTextNodes, ...await cdp.send('Memory.getDOMCounters') })
    }
    await cdp.send('DOM.enable')
    const { detachedNodes } = await cdp.send('DOM.getDetachedDomNodes')
    assert.equal(samples.at(-1).headTextNodes, samples[0].headTextNodes,
      'Route metadata must not accumulate text nodes in the document head')
    return { samples, detachedTrees: detachedNodes.length }
  } finally { await cdp.detach() }
}
