import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { clickWorkspaceLink } from './workspace-navigation.mjs'

async function seed(prisma, ownerId) {
  const { createBusinessOrganization } = await import('../support/business-organization.ts')
  const org = await createBusinessOrganization(ownerId, {
    name: 'Большая организация', timezone: 'Europe/Moscow',
    locations: Array.from({ length: 29 }, (_, i) => ({
      name: 'Филиал ' + (i + 1), city: 'Москва', address: 'Мира, ' + (i + 1), timezone: 'Europe/Moscow',
    })),
  })
  const organizationId = org.id
  const owner = await prisma.organizationMember.findFirstOrThrow({ where: { organizationId, userId: ownerId } })
  const users = Array.from({ length: 499 }, (_, i) => ({
    id: randomUUID(), firstName: 'Кадры' + (i + 1), email: randomUUID() + '@example.test',
    emailVerifiedAt: new Date(), emailNotificationsEnabled: false,
  }))
  await prisma.user.createMany({ data: users })
  const members = [owner, ...users.map(user => ({ id: randomUUID(), userId: user.id, organizationId, role: 'MEMBER' }))]
  await prisma.organizationMember.createMany({ data: members.slice(1) })
  const point = i => org.locations[i % org.locations.length].id
  await prisma.locationMember.createMany({ data: members.slice(1).map((member, i) => ({
    organizationId, locationId: point(i + 1), memberId: member.id,
  })) })
  const type = await prisma.requestType.findFirstOrThrow({ where: { organizationId, systemCode: 'OTHER' } })
  for (let day = 1; day <= 20; day++) {
    await prisma.workShift.createMany({ data: members.map((member, i) => ({
      organizationId, locationId: point(i), memberId: member.id, createdByMemberId: owner.id,
      scheduledStartAt: new Date(Date.UTC(2030, 10, day, 6)), scheduledEndAt: new Date(Date.UTC(2030, 10, day, 14)),
      breakMinutes: 30,
    })) })
    if (day <= 6) await prisma.organizationRequest.createMany({ data: members.map((member, i) => ({
      organizationId, locationId: point(i), createdByMemberId: member.id, authorMemberId: member.id,
      requestTypeId: type.id, typeNameSnapshot: type.name, systemCodeSnapshot: 'OTHER',
      status: 'PENDING', comment: 'Группа' + day + ' сотрудник ' + i,
    })) })
  }
  const counts = await Promise.all(['organizationMember', 'organizationLocation', 'workShift', 'organizationRequest']
    .map(model => prisma[model].count({ where: { organizationId } })))
  assert.deepEqual(counts, [500, 30, 10000, 3000])
  return { organizationId, locationId: point(0), counts }
}

export async function checkEndurance({ page, origin, fixture, prisma, check, expect, result, name, viewport }) {
  assert.equal(name, 'chrome', 'Heap metrics require Chromium CDP')
  const report = { viewport, loads: [], memory: [] }
  ;(result.endurance ??= []).push(report)
  const { organizationId, locationId, counts } = await seed(prisma, fixture.owner.id)
  report.counts = counts
  const base = origin + '/app/organizations/' + organizationId
  const point = 'location=' + locationId
  const calendar = base + '/schedule?' + point + '&month=2030-11'
  const inbox = base + '/requests?' + point + '&tab=incoming&pointId=' + locationId
  const rows = page.locator('.request-table-item .request-row:not([inert] *)')
  await check('endurance: large calendar and paginated inbox', async () => {
    for (const [url, endpoint] of [[calendar, 'schedule'], [inbox, 'requests/incoming']]) {
      const start = performance.now()
      const [response] = await Promise.all([
        page.waitForResponse(r => r.ok() && new URL(r.url()).pathname === '/api/organizations/' + organizationId + '/' + endpoint),
        page.goto(url),
      ])
      const data = await response.json()
      const items = data.shifts ?? data.requests
      assert.equal(items.length, endpoint === 'schedule' ? 340 : 20)
      assert(items.every(item => item.locationId === locationId))
      if (data.shifts) await expect(page.getByRole('button', { name: /^1 ноября 2030 г., смен: 17,/ })).toBeVisible()
      else await expect(rows).toHaveCount(20)
      report.loads.push({ endpoint, count: items.length, bytes: (await response.body()).length,
        readyMs: Math.round(performance.now() - start), apiMs: Math.round(response.request().timing().responseEnd) })
    }
  })
  await check('endurance: repeated event dialogs', async () => {
    await page.goto(base + '/events?' + point)
    const open = page.getByRole('button', { name: 'Создать событие', exact: true }).first()
    const modal = page.getByRole('dialog', { name: 'Новое событие', exact: true })
    await expect(open).toBeVisible()
    const cdp = await page.context().newCDPSession(page)
    let reads = 0
    const count = request => {
      if (new URL(request.url()).pathname.startsWith('/api/')) reads++
    }
    page.on('request', count)
    try {
      for (let i = 1; i <= 100; i++) {
        await open.click()
        await expect(modal).toBeVisible()
        await modal.getByRole('button', { name: 'Закрыть', exact: true }).first().click()
        await expect(modal).toHaveCount(0)
        if (i % 10 === 0) {
          await cdp.send('HeapProfiler.collectGarbage')
          const { usedSize } = await cdp.send('Runtime.getHeapUsage')
          const counters = await cdp.send('Memory.getDOMCounters')
          report.memory.push({ cycle: i, heapMiB: +(usedSize / 1048576).toFixed(2), reads, ...counters })
        }
      }
    } finally {
      page.off('request', count)
      await cdp.detach()
    }
  })
  await check('endurance: direct link, back, forward and reload retain the inbox filter', async () => {
    const target = new URL(inbox)
    target.searchParams.set('search', 'Кадры480')
    const verify = async () => {
      await expect(rows).toHaveCount(6)
      assert.equal(new URL(page.url()).searchParams.get('search'), 'Кадры480')
      const comments = await rows.locator('.request-card__comment').allTextContents()
      assert.equal(comments.length, 6)
      assert(comments.every(comment => comment.endsWith('сотрудник 480')))
    }
    await page.goto(target.href)
    await verify()
    await clickWorkspaceLink(page, 'Сотрудники')
    await expect(page.locator('.member-row').first()).toBeVisible()
    await page.goBack()
    await verify()
    await page.goForward()
    await expect(page.locator('.member-row').first()).toBeVisible()
    await page.goBack()
    await verify()
    await page.reload()
    await verify()
  })
}
