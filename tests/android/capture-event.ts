import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import type { Page } from 'playwright'

export async function captureEvent(page: Page, adb: (...args: string[]) => Buffer, id: string) {
  await page.waitForTimeout(400)
  const dir = 'artifacts/android/events'
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/' + id + '.png', adb('exec-out', 'screencap', '-p'))
  if (process.env.STAFFLY_EVENT_SIZES !== '1') return
  const initial = adb('shell', 'wm', 'size')
    .toString()
    .match(/Override size: (\d+x\d+)/)?.[1]
  try {
    for (const [size, width] of [
      ['683x1474', 390],
      ['560x1260', 320],
      ['1400x2100', 800],
    ] as const) {
      adb('shell', 'wm', 'size', size)
      await page.waitForFunction((w) => Math.abs(innerWidth - w) < 3, width)
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => {
          document.documentElement.dataset.theme = t
        }, theme)
        const targets: Record<string, string> = {
          evConflict: '.ev-confirm [role=alert]',
          evSaving: '.ev-screen .ev-submit',
          evCalendarError: '.ev-calendar .ev-inline-error button',
        }
        const focus = targets[id]
        if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded()
        if (id === 'evAudienceError') await page.getByText(/Не удалось загрузить получателей/).scrollIntoViewIfNeeded()
        await page.waitForTimeout(300)
        const metrics = await page.evaluate(() => {
          const close = document.querySelector<HTMLElement>('.ev-sheet header button, .ev-confirm header button')
          const bounds = close?.getBoundingClientRect()
          return {
            width: innerWidth,
            pageWidth: document.documentElement.scrollWidth,
            closeFocused: close?.matches(':focus-visible') ?? false,
            closeSize: close ? [close.offsetWidth, close.offsetHeight] : null,
            renderedSize: bounds ? [bounds.width, bounds.height] : null,
          }
        })
        writeFileSync(dir + '/' + width + theme + id + '.json', JSON.stringify(metrics))
        assert(metrics.pageWidth <= metrics.width)
        if (metrics.closeSize) {
          assert(metrics.closeSize.every((size) => size >= 44), id + ': кнопка закрытия меньше 44 px')
          // WebView returns fractional DOMRects at non-integral display density.
          assert(metrics.renderedSize?.every(size => Math.round(size * 100) >= 4400), id + ': кнопка сжата')
          assert(!metrics.closeFocused, id + ': кнопка закрытия получила автоматический фокус')
        }
        writeFileSync(dir + '/' + width + theme + id + '.png', adb('exec-out', 'screencap', '-p'))
      }
    }
  } finally {
    adb('shell', 'wm', 'size', initial ?? 'reset')
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light'
    })
    await page.waitForTimeout(350)
  }
}
