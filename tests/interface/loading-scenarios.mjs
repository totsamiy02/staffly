import assert from 'node:assert/strict'

async function holdRequest(page, pattern) {
  let release
  const pause = new Promise(resolve => { release = resolve })
  const pending = []
  const hold = route => {
    const resume = pause.then(() => route.continue())
    pending.push(resume)
    return resume
  }
  await page.route(pattern, hold)
  return async () => {
    release()
    await Promise.all(pending)
    await page.unroute(pattern, hold)
  }
}

export async function checkLoading({ page, workspace, organizationId, origin, theme, check }) {
  // Hold the entry module to observe startup before React can mount.
  const startApp = await holdRequest(page, '**/src/main.tsx')
  try {
    await page.goto(origin + '/auth', { waitUntil: 'commit' })
    const boot = page.locator('.staffly-boot')
    await boot.waitFor()
    await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--staffly-canvas').trim() !== '')
    const firstPaint = await boot.evaluate(node => ({
      canvas: getComputedStyle(document.documentElement).backgroundColor,
      shape: getComputedStyle(node.firstElementChild).backgroundImage,
    }))
    check('themed-startup-skeleton', firstPaint.canvas === (theme === 'dark' ? 'rgb(21, 21, 24)' : 'rgb(245, 244, 247)') && firstPaint.shape.includes('linear-gradient'))
  } finally {
    await startApp()
  }
  await page.getByRole('button', { name: 'Войти', exact: true }).waitFor()
  assert.equal(await page.locator('.app-loading').count(), 0)

  const loadImage = await holdRequest(page, '**/guide/examples/profile-save.webp')
  const image = page.locator('img[src="/guide/examples/profile-save.webp"]').first()
  const preview = page.locator('.staffly-progressive-preview__blur').first()
  let initialSize
  try {
    await page.goto(origin + '/guide/profile', { waitUntil: 'domcontentloaded' })
    await image.scrollIntoViewIfNeeded()
    await preview.waitFor()
    initialSize = await image.boundingBox()
    check('blurred-preview-before-full-image', initialSize?.height > 0 && await preview.evaluate(node => getComputedStyle(node).backgroundImage.includes('profile-save-preview.webp')))
  } finally {
    await loadImage()
  }
  await page.waitForFunction(() => document.querySelector('img[src="/guide/examples/profile-save.webp"]')?.naturalWidth > 0)
  await preview.waitFor({ state: 'detached' })
  const finalSize = await image.boundingBox()
  check('sharp-image-keeps-preview-size', finalSize && Math.abs(initialSize.height - finalSize.height) <= 1)

  const loadMembers = await holdRequest(workspace, new RegExp(`/api/organizations/${organizationId}/members\\?.*page=`))
  const skeleton = workspace.getByRole('status', { name: 'Загружаем участников…', exact: true })
  try {
    await workspace.goto(origin + `/app/organizations/${organizationId}/requests?tab=mine`)
    await workspace.getByRole('heading', { name: 'Заявки', exact: true }).waitFor()
    const more = workspace.locator('.workspace-mobile-more summary')
    if (await more.isVisible()) await more.click()
    await workspace.getByRole('link', { name: 'Сотрудники', exact: true }).click()
    await skeleton.waitFor()
    check('themed-skeleton-on-workspace-navigation', await skeleton.evaluate(node => {
      const expected = document.documentElement.dataset.theme === 'dark' ? 'rgb(21, 21, 24)' : 'rgb(246, 246, 246)'
      return getComputedStyle(document.documentElement).backgroundColor === expected && !!node.querySelector('.staffly-skeleton-shape')
    }))
  } finally {
    await loadMembers()
  }
  await workspace.getByRole('table', { name: 'Сотрудники организации', exact: true }).waitFor()
  await skeleton.waitFor({ state: 'detached' })
}
