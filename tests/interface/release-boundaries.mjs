import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { assertResponseStatus } from '../support/response-status.mjs'
import { addBrowserSession } from './fixtures.ts'

const exact = name => ({ name, exact: true })
const visible = { timeout: 20000 }

export async function checkReleaseBoundaries({ browser, page, context, contextOptions, origin, fixture, points, prisma, check, expect, result, output, name, viewport }) {
  const { createOrganization } = await import('../../src/server/organizations/organization-service.ts')
  const { createBusinessOrganization } = await import('../support/business-organization.ts')
  const { selectOrganizationPlan, subscriptionDetails } = await import('../../src/server/subscriptions/service.ts')
  const { saveAccessRole, saveMemberAccess } = await import('../../src/server/organizations/access/access-service.ts')
  const { locationContext } = await import('../../src/server/organizations/location-context.ts')
  const { zonedDateAndTime } = await import('../../src/app/schedule/date-utils.ts')

  const business = fixture.org
  const [businessPoint] = points
  const ownerId = fixture.owner.id
  const team = await createBusinessOrganization(ownerId, {
    name: 'Команда — проверка трёх организаций', timezone: 'Asia/Yekaterinburg',
    firstLocation: { name: 'Смена на Урале', city: 'Екатеринбург', address: 'Учебная, 2', timezone: 'Asia/Yekaterinburg' },
    locations: [{ name: 'Пункт обслуживания', city: 'Пермь', address: 'Учебная, 3', timezone: 'Asia/Yekaterinburg' }],
  })
  const [teamPoint, teamSecondaryPoint] = team.locations
  await selectOrganizationPlan(ownerId, team.id, 'TEAM', (await subscriptionDetails(ownerId, team.id)).revision)
  const free = await createOrganization(ownerId, {
    name: 'Бесплатный — проверка трёх организаций', timezone: 'Europe/Kaliningrad',
    firstLocation: { name: 'Западная точка', city: 'Калининград', address: 'Учебная, 4', timezone: 'Europe/Kaliningrad' },
  })
  const [freePoint] = free.locations
  const workspaces = [
    { org: business, point: businessPoint, title: 'Планёрка на Бизнесе', plan: 'BUSINESS' },
    { org: team, point: teamPoint, title: 'Инструктаж на Команде', plan: 'TEAM' },
    { org: free, point: freePoint, title: 'Встреча на Бесплатном', plan: 'FREE' },
  ]
  const url = (org, point, section = 'events') => `${origin}/app/organizations/${org.id}/${section}?location=${point.id}`
  const api = (org, endpoint) => `/api/organizations/${org.id}/${endpoint}`
  const publish = target => target.getByRole('button', exact('Создать событие')).first()
  const row = (target, title) => target.locator('.event-row').filter({ hasText: title })
  const activate = target => contextOptions.hasTouch ? target.tap() : target.click()
  const eventForm = target => target.getByRole('dialog', exact('Новое событие'))
  const shot = async (target, suffix) => {
    const file = `${name}-${viewport}-release-${suffix}.png`
    await target.locator('.workspace-content').scrollIntoViewIfNeeded()
    await target.screenshot({ path: path.join(output, file), animations: 'disabled' })
    result.screenshots.push(file)
  }
  const watch = target => {
    target.on('pageerror', failure => result.errors.push({ browser: name, viewport, scenario: 'release-boundaries', message: failure.message, stack: failure.stack }))
  }
  const saveEvent = async (target, org, point, title) => {
    await activate(publish(target))
    const form = eventForm(target)
    await form.getByRole('textbox', { name: /^Название/ }).fill(title)
    const [response] = await Promise.all([
      target.waitForResponse(item => item.request().method() === 'POST' && new URL(item.url()).pathname === api(org, 'events')),
      activate(form.getByRole('button', exact('Опубликовать событие'))),
    ])
    await assertResponseStatus(response, 201)
    assert.equal(new URL(response.url()).searchParams.get('locationId'), point.id)
    const { event } = await response.json()
    assert.equal(event.organizationId, org.id)
    assert.equal(event.status, 'UPCOMING')
    assert.equal(event.revision, 1)
    const current = await prisma.organizationEvent.findUniqueOrThrow({ where: { id: event.id }, include: { locations: true } })
    assert.equal(current.title, title)
    assert.equal(current.organizationId, org.id)
    assert.deepEqual(current.locations.map(location => location.locationId), [point.id])
    assert.equal(current.timezone, point.timezone)
    const submitted = response.request().postDataJSON()
    const localStart = zonedDateAndTime(current.startAt.toISOString(), point.timezone)
    assert.deepEqual(localStart, { date: submitted.startDate, time: submitted.startTime })
    const detail = target.getByRole('dialog', exact(title))
    await activate(detail.getByRole('button', exact('Закрыть')).first())
    await expect(detail).toBeHidden()
    return submitted
  }

  await check('release-boundaries: concurrent publications stay in three organizations on three tariffs', async () => {
    const tabs = await Promise.all(workspaces.map(() => context.newPage()))
    try {
      await Promise.all(workspaces.map(({ org, point }, index) => {
        watch(tabs[index])
        return tabs[index].goto(url(org, point))
      }))
      await Promise.all(workspaces.map(({ org, point, title }, index) => saveEvent(tabs[index], org, point, title)))
      await Promise.all(tabs.map(tab => tab.reload()))
      for (const [index, { org, point, title }] of workspaces.entries()) {
        const tab = tabs[index]
        await expect(tab.getByRole('button', exact('Об организации: ' + org.name))).toBeVisible(visible)
        await expect(tab.locator('.workspace-location-banner strong')).toHaveText(point.name)
        await expect(row(tab, title)).toBeVisible(visible)
        for (const item of workspaces.filter(item => item.org.id !== org.id)) await expect(row(tab, item.title)).toHaveCount(0)
        await tab.bringToFront()
        await shot(tab, workspaces[index].plan.toLowerCase())
      }
      assert.equal(await prisma.authSession.count({ where: { userId: ownerId, revokedAt: { not: null } } }), 0)
    } finally { await Promise.all(tabs.map(tab => tab.close())) }
  })

  await check('release-boundaries: planning is allowed on Business and remains locked on Team and Free', async () => {
    await prisma.organization.update({ where: { id: business.id }, data: { coverageEnabled: true } })
    for (const { org, point, plan } of workspaces) {
      let bearer
      const requestLog = request => {
        if (new URL(request.url()).pathname === api(org, 'subscription')) bearer = request.headers().authorization
      }
      page.on('request', requestLog)
      try {
        const [response] = await Promise.all([
          page.waitForResponse(item => item.request().method() === 'GET' && new URL(item.url()).pathname === api(org, 'subscription')),
          page.goto(url(org, point, 'schedule/demand')),
        ])
        assert.equal(response.status(), 200)
        assert.equal((await response.json()).subscription.effectivePlan, plan)
        assert(bearer)
        const demand = await page.request.get(`${origin}${api(org, 'schedule/demand')}?locationId=${point.id}`, { headers: { authorization: bearer } })
        if (plan === 'BUSINESS') {
          await expect(page.getByRole('heading', exact('Потребность в сотрудниках'))).toBeVisible(visible)
          assert.equal(demand.status(), 200)
        } else {
          await expect(page.getByRole('button', exact('Открыть возможности тарифа'))).toBeVisible(visible)
          await expect(page.getByRole('heading', exact('Потребность в сотрудниках'))).toHaveCount(0)
          await assertResponseStatus(demand, 403)
          assert.equal((await demand.json()).code, 'SUBSCRIPTION_FEATURE_REQUIRED')
        }
      } finally { page.off('request', requestLog) }
    }
  })

  await check('release-boundaries: one employee sees different event rights by organization and point', async () => {
    const person = await prisma.user.create({ data: {
      email: `workspace-${randomUUID()}@example.test`, emailVerifiedAt: new Date(), firstName: 'Алексей', passwordHash: fixture.owner.passwordHash,
    } })
    const assign = async (org, assignments) => {
      const member = await prisma.organizationMember.create({ data: { organizationId: org.id, userId: person.id } })
      await prisma.locationMember.createMany({ data: assignments.map(([point, role]) => ({ organizationId: org.id, locationId: point.id, memberId: member.id, role })) })
      return member
    }
    const customMember = await assign(business, [[businessPoint, 'MEMBER']])
    await assign(team, [[teamPoint, 'ADMIN'], [teamSecondaryPoint, 'MEMBER']])
    const freeMember = await assign(free, [[freePoint, 'MEMBER']])
    await locationContext.run({ organizationId: business.id, locationId: businessPoint.id }, async () => {
      const role = await saveAccessRole(ownerId, business.id, null, { name: 'Чтение событий', description: '', permissions: ['events.view'] })
      await saveMemberAccess(ownerId, business.id, customMember.id, { organizationRoleId: null, assignments: [{ locationId: businessPoint.id, roleId: role.id }] })
    })
    // Publication freezes the audience. Give the new test actor access to these two existing events explicitly.
    for (const [org, member, title] of [[business, customMember, workspaces[0].title], [free, freeMember, workspaces[2].title]]) {
      const event = await prisma.organizationEvent.findFirstOrThrow({ where: { organizationId: org.id, title } })
      await prisma.eventRecipient.create({ data: { organizationId: org.id, eventId: event.id, memberId: member.id } })
    }
    const session = await browser.newContext(contextOptions)
    try {
      const theme = await page.evaluate(() => localStorage.getItem('staffly.theme'))
      await session.addInitScript(value => {
        localStorage.setItem('staffly-cookie-consent', 'necessary')
        localStorage.setItem('staffly.theme', value ?? 'light')
      }, theme)
      await addBrowserSession(session, origin, person.id)
      const adminTab = await session.newPage()
      const guestTab = await session.newPage()
      watch(adminTab)
      watch(guestTab)
      let bearer
      adminTab.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/organizations/')) bearer = request.headers().authorization ?? bearer })
      await adminTab.goto(url(team, teamPoint))
      await expect(adminTab.getByRole('heading', exact('События'))).toBeVisible(visible)
      await expect(publish(adminTab)).toBeVisible()
      const eventBody = await saveEvent(adminTab, team, teamPoint, 'Событие администратора точки')
      assert(bearer)
      for (const [org, point, title] of [
        [team, teamSecondaryPoint, 'Инструктаж на Команде'],
        [free, freePoint, 'Встреча на Бесплатном'],
        [business, businessPoint, 'Планёрка на Бизнесе'],
      ]) {
        await guestTab.goto(url(org, point))
        await expect(guestTab.getByRole('heading', exact('События'))).toBeVisible(visible)
        if (org.id === team.id) {
          // Events are organization-wide, so the form remains reachable to a manager of another point.
          const notice = guestTab.locator('.notification-alert').filter({ hasText: 'Событие администратора точки' })
          await expect(notice).toBeVisible(visible)
          if (guestTab.viewportSize().width <= 800) {
            const profile = guestTab.getByRole('button', exact('Открыть профиль'))
            await expect(profile).toBeVisible()
            const button = await profile.boundingBox()
            const alert = await notice.boundingBox()
            assert(alert.y >= button.y + button.height, 'Floating notification must leave the profile button visible')
          }
          const more = guestTab.locator('.workspace-mobile-more summary')
          if (await more.isVisible()) {
            const nav = await guestTab.locator('.workspace-mobile-nav').boundingBox()
            const card = await notice.boundingBox()
            assert(card.y + card.height <= nav.y, 'Floating notification must leave the mobile navigation visible')
            await more.click()
            await expect(notice).toBeHidden({ timeout: 1000 })
            const popup = guestTab.locator('.workspace-mobile-more > div')
            await expect(popup).toBeVisible(visible)
            await expect.poll(async () => {
              const box = await popup.boundingBox()
              return !!box && box.x >= 0 && box.x + box.width <= guestTab.viewportSize().width &&
                box.y >= 0 && box.y + box.height <= nav.y
            }).toBe(true)
            await more.click()
            await expect(popup).toBeHidden(visible)
            await expect(notice).toBeVisible(visible)
          }
          await activate(publish(guestTab))
          const form = eventForm(guestTab)
          await expect(notice).toBeHidden({ timeout: 1000 })
          await expect(form.getByRole('checkbox', exact(teamPoint.name))).toBeVisible(visible)
          await expect(form.getByRole('checkbox', exact(point.name))).toHaveCount(0)
          await expect(form.getByRole('button', exact('Вся организация'))).toHaveCount(0)
          await shot(guestTab, 'point-permissions')
          await activate(form.getByRole('button', exact('Закрыть')).first())
          await expect(form).toBeHidden()
          await expect(notice).toBeVisible(visible)
        } else {
          await expect(publish(guestTab)).toHaveCount(0)
          await expect(row(guestTab, title)).toBeVisible(visible)
        }
        const rejected = await guestTab.request.post(`${origin}${api(org, 'events')}?locationId=${point.id}`, {
          headers: { authorization: bearer },
          data: { ...eventBody, title: 'Запрещённая публикация', locationIds: [point.id], submissionKey: randomUUID() },
        })
        await assertResponseStatus(rejected, 403)
        assert.equal((await rejected.json()).code, 'INSUFFICIENT_PERMISSIONS')
        assert.equal(await prisma.organizationEvent.count({ where: { organizationId: org.id, title: 'Запрещённая публикация' } }), 0)
        await expect(row(adminTab, 'Событие администратора точки')).toBeVisible()
      }
      await guestTab.bringToFront()
      await shot(guestTab, 'read-only-role')
    } finally { await session.close() }
  })
}
