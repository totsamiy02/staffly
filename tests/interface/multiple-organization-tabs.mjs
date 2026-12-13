import { clickWorkspaceLink } from './workspace-navigation.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'

const rendered = { timeout: 20000 }
const workspace = (organization, location, section = 'events') =>
  `/app/organizations/${organization.id}/${section}?location=${location.id}`

async function checkWorkspace(tab, expect, organization, location) {
  await expect(tab.getByRole('button', { name: 'Об организации: ' + organization.name, exact: true })).toBeVisible(rendered)
  await expect(tab.locator('.workspace-location-banner strong')).toHaveText(location.name, rendered)
  const url = new URL(tab.url())
  assert(url.pathname.startsWith('/app/organizations/' + organization.id + '/'))
  assert.equal(url.searchParams.get('location'), location.id)
}

async function eventForm(tab, expect) {
  await tab.getByRole('button', { name: 'Создать событие', exact: true }).first().click()
  const modal = tab.getByRole('dialog', { name: 'Новое событие', exact: true })
  await expect(modal).toBeVisible()
  return modal
}

async function closeEvent(tab, expect, title) {
  const modal = tab.getByRole('dialog', { name: title, exact: true })
  await modal.getByRole('button', { name: 'Закрыть', exact: true }).first().click()
  await expect(modal).toBeHidden()
}

export async function checkMultipleOrganizationTabs({ context, origin, fixture, points, prisma, check, expect, result, output, name, viewport }) {
  const { createBusinessOrganization } = await import('../support/business-organization.ts')
  const other = await createBusinessOrganization(fixture.owner.id, {
    name: 'Вторая организация — браузерная проверка',
    description: 'Синтетическое рабочее пространство двух вкладок.',
    timezone: 'Asia/Yekaterinburg',
    firstLocation: { name: 'Восточная точка', city: 'Екатеринбург', address: 'Учебная, 2', timezone: 'Asia/Yekaterinburg' },
  })
  const tabs = []
  const track = async () => {
    const tab = await context.newPage()
    tab.on('pageerror', error => result.errors.push({ browser: name, viewport, scenario: 'multitab', message: error.message }))
    return tab
  }
  const openTabs = async count => {
    const batch = await Promise.all(Array.from({ length: count }, track))
    tabs.push(...batch)
    return batch
  }
  const visit = (tab, organization, location, section) => tab.goto(origin + workspace(organization, location, section), { waitUntil: 'domcontentloaded' })
  const a = fixture.org
  const b = other
  const [aFirst, aSecond] = points
  const [bPoint] = b.locations
  const labelA = 'Планёрка первой организации'
  const labelB = 'Инструктаж второй организации'
  const changedTitle = labelA + ' — обновлено'
  const recorded = (tab, title) => tab.locator('.event-row').filter({ hasText: title })
  const capture = async (tab, label) => {
    const file = `${name}-${viewport}-multitab-${label}.png`
    await tab.screenshot({ path: path.join(output, file), animations: 'disabled', fullPage: false })
    result.screenshots.push(file)
  }

  try {
    await check('multitab: one browser session keeps three workspace and point selections isolated', async () => {
      const trio = await openTabs(3)
      const [first, second, sibling] = trio
      const refreshes = []
      for (const tab of trio) tab.on('response', response => {
        if (new URL(response.url()).pathname === '/api/auth/refresh') refreshes.push(response.status())
      })
      await Promise.all([visit(first, a, aFirst), visit(second, b, bPoint), visit(sibling, a, aSecond)])
      await Promise.all([
        checkWorkspace(first, expect, a, aFirst),
        checkWorkspace(second, expect, b, bPoint),
        checkWorkspace(sibling, expect, a, aSecond),
      ])
      assert.equal(refreshes.filter(status => status === 200).length, 3)
      assert.deepEqual(refreshes.filter(status => status >= 400), [])

      const switcher = first.locator('.workspace-sidebar .location-switcher')
      const trigger = switcher.locator('.location-switcher__trigger')
      if (await trigger.count()) await trigger.click()
      await switcher.getByRole('button', { name: new RegExp(aSecond.name) }).click()
      await checkWorkspace(first, expect, a, aSecond)
      await checkWorkspace(second, expect, b, bPoint)
      await checkWorkspace(sibling, expect, a, aSecond)
      await visit(first, a, aFirst)
      await checkWorkspace(first, expect, a, aFirst)
      for (const [tab, text] of [[first, 'Фильтр первой вкладки'], [second, 'Фильтр второй вкладки'], [sibling, 'Фильтр третьей вкладки']]) {
        await tab.getByRole('textbox', { name: 'Поиск событий' }).fill(text)
        await expect.poll(() => new URL(tab.url()).searchParams.get('search')).toBe(text)
      }
      await Promise.all(trio.map(tab => tab.reload({ waitUntil: 'domcontentloaded' })))
      for (const [tab, text] of [[first, 'Фильтр первой вкладки'], [second, 'Фильтр второй вкладки'], [sibling, 'Фильтр третьей вкладки']]) {
        const input = tab.getByRole('textbox', { name: 'Поиск событий' })
        await expect(input).toHaveValue(text, rendered)
        await input.clear()
        await expect.poll(() => new URL(tab.url()).searchParams.get('search')).toBe('')
      }
      assert.equal(await prisma.authSession.count({ where: { userId: fixture.owner.id, revokedAt: { not: null } } }), 0)
    })

    await check('multitab: separate drafts restore after reload and concurrent submits persist in the correct organizations', async () => {
      const [first, second, sibling] = tabs
      for (const [tab, title] of [[first, labelA], [second, labelB]]) {
        const modal = await eventForm(tab, expect)
        await modal.getByRole('textbox', { name: /^Название/ }).fill(title)
        await expect(modal).toContainText('Черновик сохранён в этой вкладке')
        await modal.getByRole('button', { name: 'Закрыть', exact: true }).last().click()
        await tab.getByRole('dialog', { name: 'Есть несохранённые изменения', exact: true })
          .getByRole('button', { name: 'Сохранить черновик и выйти', exact: true }).click()
        await expect(modal).toBeHidden()
      }
      await Promise.all([first.reload({ waitUntil: 'domcontentloaded' }), second.reload({ waitUntil: 'domcontentloaded' })])
      await Promise.all([checkWorkspace(first, expect, a, aFirst), checkWorkspace(second, expect, b, bPoint)])
      const [formA, formB] = await Promise.all([eventForm(first, expect), eventForm(second, expect)])
      for (const [modal, title] of [[formA, labelA], [formB, labelB]]) {
        await modal.getByRole('button', { name: 'Восстановить', exact: true }).click()
        await expect(modal.getByRole('textbox', { name: /^Название/ })).toHaveValue(title)
      }
      await capture(first, 'restored-org-a')
      await capture(second, 'restored-org-b')

      const created = await Promise.all([[first, formA, a, aFirst], [second, formB, b, bPoint]].map(async ([tab, form, organization, point]) => {
        const publish = form.getByRole('button', { name: 'Опубликовать событие', exact: true })
        let response
        try {
          const [saved] = await Promise.all([
            tab.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/organizations/${organization.id}/events`, { timeout: 15000 }),
            publish.click(),
          ])
          response = saved
        } catch (error) {
          const invalid = await tab.locator('.event-form :invalid').evaluateAll(fields => fields.map(field => ({ label: field.closest('label')?.textContent?.trim(), value: field.value, reason: field.validationMessage })).filter(field => field.reason))
          const alerts = await form.getByRole('alert').allTextContents()
          throw new Error(`${point.name}: ${error.message}\n${JSON.stringify({ invalid, alerts })}`)
        }
        assert.equal(response.status(), 201)
        assert.equal(new URL(response.url()).searchParams.get('locationId'), point.id)
        return (await response.json()).event.id
      }))
      for (const [id, organization, location, title] of [[created[0], a, aFirst, labelA], [created[1], b, bPoint, labelB]]) {
        const saved = await prisma.organizationEvent.findUniqueOrThrow({ where: { id }, include: { locations: true } })
        assert.equal(saved.organizationId, organization.id)
        assert.equal(saved.title, title)
        assert.deepEqual(saved.locations.map(row => row.locationId), [location.id])
      }
      await closeEvent(first, expect, labelA)
      await closeEvent(second, expect, labelB)
      await expect(recorded(first, labelA)).toBeVisible(rendered)
      await expect(recorded(second, labelB)).toBeVisible(rendered)
      await expect(recorded(first, labelB)).toHaveCount(0)
      await expect(recorded(second, labelA)).toHaveCount(0)

      // An active window may reconnect when focus returns. Neither tab is reloaded here.
      await sibling.bringToFront()
      await expect(recorded(sibling, labelA)).toBeVisible(rendered)
      await expect(recorded(sibling, labelB)).toHaveCount(0)
    })

    await check('multitab: changing and cancelling an event refreshes siblings and preserves the other organization', async () => {
      const [first, second, sibling] = tabs
      await first.bringToFront()
      await recorded(first, labelA).click()
      const initialDetail = first.getByRole('dialog', { name: labelA, exact: true })
      await initialDetail.getByRole('button', { name: 'Редактировать', exact: true }).click()
      const editor = first.getByRole('dialog', { name: 'Редактировать событие', exact: true })
      await editor.getByRole('textbox', { name: /^Название/ }).fill(changedTitle)
      await editor.getByRole('button', { name: 'Сохранить изменения', exact: true }).click()
      await closeEvent(first, expect, changedTitle)
      await sibling.bringToFront()
      await expect(recorded(sibling, changedTitle)).toBeVisible(rendered)

      await recorded(sibling, changedTitle).click()
      const detail = sibling.getByRole('dialog', { name: changedTitle, exact: true })
      await detail.getByRole('button', { name: 'Отменить событие', exact: true }).click()
      const confirmation = sibling.getByRole('dialog', { name: 'Отменить событие?', exact: true })
      await confirmation.getByRole('button', { name: 'Отменить событие', exact: true }).click()
      await expect(confirmation).toBeHidden(rendered)
      const event = await prisma.organizationEvent.findFirstOrThrow({ where: { organizationId: a.id, title: changedTitle } })
      assert(event.cancelledAt)
      await first.bringToFront()
      await expect(recorded(first, changedTitle)).toHaveCount(0, rendered)
      await second.bringToFront()
      await expect(recorded(second, labelB)).toBeVisible()
      await expect(recorded(second, changedTitle)).toHaveCount(0)
    })

    await check('multitab: seven open tabs still load and use both workspaces with one session', async () => {
      const extraTabs = await openTabs(4)
      await Promise.all(extraTabs.map((tab, index) => {
        const organization = index % 2 ? a : b
        const point = index % 2 ? aSecond : bPoint
        return visit(tab, organization, point, 'employees')
      }))
      for (const [index, tab] of extraTabs.entries()) {
        const organization = index % 2 ? a : b
        const point = index % 2 ? aSecond : bPoint
        await checkWorkspace(tab, expect, organization, point)
        await tab.bringToFront()
        await clickWorkspaceLink(tab, 'События')
        await expect(tab.getByRole('heading', { name: 'События', exact: true })).toBeVisible(rendered)
        const search = tab.getByRole('textbox', { name: 'Поиск событий' })
        await search.fill('Поиск во вкладке ' + index)
        await expect.poll(() => new URL(tab.url()).searchParams.get('search')).toBe('Поиск во вкладке ' + index)
      }
      assert.equal(await prisma.authSession.count({ where: { userId: fixture.owner.id, revokedAt: { not: null } } }), 0)
    })

    await check('multitab: quick navigation from employees keeps the events route', async () => {
      const tab = await track()
      try {
        await visit(tab, a, aFirst, 'employees')
        const search = tab.getByRole('searchbox', { name: 'Поиск сотрудника' })
        await expect(search).toBeVisible(rendered)
        const more = tab.locator('.workspace-mobile-more summary')
        if (await more.isVisible()) await more.click()
        // Navigate before the queued filter write runs.
        await tab.getByRole('link', { name: 'События', exact: true }).evaluate(link => {
          window.addEventListener('input', () => link.click(), { once: true })
        })
        await search.fill('Иван')
        await expect(tab.getByRole('heading', { name: 'События', exact: true })).toBeVisible(rendered)
        await expect(tab.getByRole('textbox', { name: 'Поиск событий' })).toHaveValue('')
      } finally {
        await tab.close()
      }
    })

    await check('multitab: stale profile edits retain the input and cannot overwrite a newer revision', async () => {
      const [first, second, sibling] = tabs
      await Promise.all([visit(first, a, aFirst, 'settings'), visit(second, b, bPoint, 'settings'), visit(sibling, a, aSecond, 'settings')])
      const editor = tab => tab.locator('.organization-profile-editor')
      const field = tab => editor(tab).getByRole('textbox', { name: 'Сфера деятельности', exact: true })
      const save = tab => editor(tab).getByRole('button', { name: 'Сохранить', exact: true })
      const submit = async tab => {
        const [response] = await Promise.all([
          tab.waitForResponse(item => item.request().method() === 'PATCH' && new URL(item.url()).pathname === `/api/organizations/${a.id}`),
          save(tab).click(),
        ])
        return response.status()
      }
      for (const [tab, text] of [[first, 'Актуальная версия'], [sibling, 'Текст устаревшей вкладки']]) {
        await tab.bringToFront()
        await editor(tab).getByRole('button', { name: 'Редактировать', exact: true }).click()
        await field(tab).fill(text)
      }
      await first.bringToFront()
      assert.equal(await submit(first), 200)
      await expect(editor(first)).toContainText('Актуальная версия')
      await sibling.bringToFront()
      assert.equal(await submit(sibling), 409)
      await expect(sibling.getByText('Профиль уже изменился.', { exact: false }).first()).toBeVisible()
      await expect(field(sibling)).toHaveValue('Текст устаревшей вкладки')
      await capture(sibling, 'profile-conflict')
      assert.equal((await prisma.organization.findUniqueOrThrow({ where: { id: a.id } })).industry, 'Актуальная версия')
      await checkWorkspace(second, expect, b, bPoint)
      await expect(editor(second)).not.toContainText('Актуальная версия')
      await expect(editor(second)).not.toContainText('Текст устаревшей вкладки')
    })

    await check('multitab: logout expires both organizations and re-login opens the original workspace', async () => {
      const session = await context.browser().newContext({ viewport: tabs[0].viewportSize(), locale: 'ru-RU' })
      try {
        await session.addInitScript(() => localStorage.setItem('staffly-cookie-consent', 'necessary'))
        const first = await session.newPage()
        const second = await session.newPage()
        const login = async tab => {
          await tab.getByRole('textbox', { name: 'Электронная почта', exact: true }).fill(fixture.owner.email)
          await tab.getByLabel('Пароль', { exact: true }).fill(fixture.password)
          await tab.getByRole('button', { name: 'Войти', exact: true }).click()
          await expect(tab.getByRole('button', { name: 'Открыть профиль', exact: true })).toBeVisible(rendered)
        }
        await visit(first, a, aFirst)
        await login(first)
        await visit(second, b, bPoint)
        await checkWorkspace(second, expect, b, bPoint)
        await checkWorkspace(first, expect, a, aFirst)
        await second.bringToFront()
        const form = await eventForm(second, expect)
        await form.getByRole('textbox', { name: /^Название/ }).fill('Черновик предыдущего сеанса')
        await expect(form).toContainText('Черновик сохранён в этой вкладке')
        await form.getByRole('button', { name: 'Закрыть', exact: true }).last().click()
        await second.getByRole('button', { name: 'Сохранить черновик и выйти', exact: true }).click()
        await expect(form).toBeHidden()
        await first.bringToFront()
        await first.getByRole('button', { name: 'Открыть профиль', exact: true }).click()
        await first.getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
        await expect(first).toHaveURL(url => url.pathname === '/', rendered)
        await second.bringToFront()
        await expect(second.getByRole('button', { name: 'Войти', exact: true })).toBeVisible(rendered)
        await expect(second.getByRole('heading', { name: 'События', exact: true })).toHaveCount(0)
        await login(second)
        await checkWorkspace(second, expect, b, bPoint)
        const freshForm = await eventForm(second, expect)
        await expect(freshForm.getByRole('textbox', { name: /^Название/ })).toHaveValue('')
        await expect(freshForm.getByRole('button', { name: 'Восстановить', exact: true })).toHaveCount(0)
        await checkWorkspace(tabs[0], expect, a, aFirst)
      } finally {
        await session.close()
      }
    })
  } catch (error) {
    await Promise.allSettled(tabs.map((tab, index) => capture(tab, `failure-${index + 1}`)))
    throw error
  } finally {
    await Promise.all(tabs.map(tab => tab.close()))
  }
}
