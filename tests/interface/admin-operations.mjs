import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { holdRequests } from './hold-requests.mjs'

export async function checkOperations({page,nav,check,expect,org,user,pin,context,databasePool,prisma,output,result,tag,operationsJob,operationsErrorId,noOverflow,parentPage,publishOperationsSnapshot,operationsNodeId,organizationReadFailures}){
  const shot=async name=>{await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));const file=`operations-${tag}-${name}.png`;await page.screenshot({path:path.join(output,file),fullPage:true});result.screenshots.push(file)}
  await check('operations service shows real process and task snapshots without private configuration',async()=>{
    await nav('Состояние сервиса');await expect(page.getByRole('heading',{name:'Состояние сервиса',exact:true})).toBeVisible();await expect(page.locator('.admin-ops-banner')).toContainText('Есть сигналы для проверки')
    const failures = page.locator('.admin-panel').filter({ has: page.getByRole('heading', { name: 'Сбои API за 24 часа', exact: true }) })
    await expect(failures).toContainText('Неполная история')
    await expect(failures).toContainText(/Учтено [1-9]\d* сбо/)
    await expect(failures.getByRole('img', { name: 'График: Ответы 5xx' })).toBeVisible()
    await page.locator('.admin-ops-node>.admin-disclosure-trigger').first().click();await expect(page.locator('.admin-ops-node.is-open')).toContainText('Подготовка отчётов');await expect(page.locator('.admin-ops-node.is-open')).toContainText('Средний ответ')
    await noOverflow();assert(!(await page.locator('.admin-main').innerText()).includes('private-operations-ui-marker'));await shot('service')
  })
  await check('expected 404 has no support code; a real server failure has a copyable reference searchable by the administrator',async()=>{
    await parentPage.goto(new URL(page.url()).origin+'/app/settings')
    await expect(parentPage.locator('.account-settings-content')).toContainText(String(user.publicId))
    await parentPage.getByRole('button',{name:'Открыть профиль',exact:true}).click();await expect(parentPage.locator('.profile-account-reference')).toHaveCount(0);await expect(parentPage.getByRole('region',{name:'Профиль пользователя'}).getByRole('link',{name:/Настройки профиля/})).toHaveAttribute('href','/app/settings')
    const identity=path.join(output,'operations-'+tag+'-user-identity.png');await parentPage.screenshot({path:identity,fullPage:true});result.screenshots.push(path.basename(identity))
    await parentPage.goto(new URL(page.url()).origin+'/app/organizations/6f3521d3-a3a1-4bd1-b5da-1cf249394d9f')
    await expect(parentPage.getByRole('heading',{name:'Нет доступа или организация удалена',exact:true})).toBeVisible()
    await expect(parentPage.locator('.request-error-reference')).toHaveCount(0)
    let code
    organizationReadFailures.add(org.id)
    try {
      const failureResponse = parentPage.waitForResponse(response => new URL(response.url()).pathname === '/api/organizations/'+org.id && response.status() === 500)
      await parentPage.goto(new URL(page.url()).origin+'/app/organizations/'+org.id)
      const reference=parentPage.locator('.request-error-reference code').first()
      await expect(reference).toBeVisible()
      code=await reference.innerText()
      assert.match(code,/^[0-9a-f-]{36}$/)
      assert.equal((await (await failureResponse).json()).errorId,code)
      assert(!(await parentPage.locator('body').innerText()).includes('private-operations-ui-marker'))
    } finally {
      organizationReadFailures.delete(org.id)
    }
    const failure=path.join(output,'operations-'+tag+'-user-error.png');await parentPage.screenshot({path:failure,fullPage:true});result.screenshots.push(path.basename(failure))
    await publishOperationsSnapshot({role:'api',ready:()=>true,nodeId:operationsNodeId,http:()=>({requests:147,errors:1,active:0,meanMs:18.4})})
    await nav('Поддержка');await page.getByRole('searchbox',{name:'Поиск диагностики',exact:true}).fill(code);await expect(page.locator('[data-admin-record]')).toHaveCount(1)
    await page.getByRole('link',{name:'Разобрать',exact:true}).click();await expect(page.locator('.admin-main')).toContainText(code);await expect(page.locator('.admin-main')).toContainText(String(user.publicId));await shot('user-error-diagnostic')
    await parentPage.goto(new URL(page.url()).origin+'/app')
    await expect(parentPage.locator('.organizations-page')).toBeVisible()
  })
  await check('offline errors retain a visible code and arrive in support when the connection returns',async()=>{
    await context.setOffline(true)
    let code
    try{
      await nav('Фоновые задачи')
      await expect(page).toHaveURL(url=>url.pathname==='/admin/operations/jobs')
      const failure=page.getByRole('main').getByRole('alert').filter({
        has:page.getByRole('heading',{name:'Не удалось загрузить страницу',exact:true}),
      })
      const reference=failure.locator('.request-error-reference code')
      await expect(reference).toBeVisible();code=await reference.innerText();assert.match(code,/^[0-9a-f-]{36}$/)
      await expect(failure).toContainText('после восстановления связи');await noOverflow();await shot('offline-error')
    }finally{await context.setOffline(false)}
    await expect.poll(async()=>await prisma.platformRequestError.count({where:{id:code,source:'client'}})).toBe(1)
    await nav('Поддержка');await page.getByRole('searchbox',{name:'Поиск диагностики',exact:true}).fill(code);await expect(page.locator('[data-admin-record]')).toHaveCount(1);await page.getByRole('link',{name:'Разобрать',exact:true}).click();await expect(page.locator('.admin-main')).toContainText('Сообщение устройства');await shot('browser-diagnostic')
  })
  await check('support finds a real error by code and copies safe diagnostics when clipboard access is denied',async()=>{
    await nav('Поддержка');await page.getByRole('searchbox',{name:'Поиск диагностики',exact:true}).fill(operationsErrorId);await page.getByRole('button',{name:'Найти',exact:true}).click();await expect(page.locator('[data-admin-record]')).toHaveCount(1)
    const metrics = page.locator('.admin-stats .admin-stat > strong')
    await expect(metrics).toHaveText(['1','1','1','0'])
    await expect(page.locator('.admin-main')).not.toContainText('private-operations-ui-marker')
    const filters = page.getByRole('button',{name:'Ещё фильтры',exact:true})
    await filters.click()
    await expect(page.getByRole('combobox',{name:'Ответственный',exact:true})).toBeVisible()
    await page.getByRole('button',{name:'Скрыть фильтры',exact:true}).click()
    await expect(page.getByRole('combobox',{name:'Ответственный',exact:true})).not.toBeVisible()
    const incident = page.locator('[data-admin-record]').first()
    await incident.getByRole('button',{name:'Подробнее',exact:true}).click()
    const detail = page.locator('.admin-row-detail')
    await expect(detail.getByRole('heading',{name:'Ответственный за разбор'})).toBeVisible()
    await expect(detail.locator('.admin-work-owner')).toBeVisible()
    await noOverflow()
    await shot('support-inline')
    await incident.getByRole('button',{name:'Свернуть',exact:true}).click()
    await expect(detail).toHaveCount(0)
    await page.getByRole('link',{name:'Разобрать',exact:true}).click();await expect(page.getByRole('heading',{name:'Разбор сбоя',exact:true})).toBeVisible();await expect(page.locator('.admin-main')).toContainText('42P01');await expect(page.locator('.admin-main')).toContainText(org.name)
    assert(!(await page.locator('.admin-main').innerText()).includes('private-operations-ui-marker'));assert(!(await page.locator('.admin-main').innerText()).includes(user.email))
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('denied')}}}))
    await page.getByRole('button',{name:'Скопировать диагностику',exact:true}).click();await expect(page.locator('.admin-ops-copy [role=status]')).toContainText('Текст выделен')
    const selection=await page.getByRole('textbox',{name:'Диагностика для копирования',exact:true}).evaluate(node=>({selected:node.value.slice(node.selectionStart,node.selectionEnd),value:node.value}));assert.equal(selection.selected,selection.value);assert(selection.selected.includes(operationsErrorId));await noOverflow();await shot('diagnostic')
    await page.getByRole('button',{name:/^К /}).click();await expect(page.getByRole('heading',{name:'Поддержка',exact:true})).toBeVisible();await expect(page.getByRole('searchbox',{name:'Поиск диагностики',exact:true})).toHaveValue(operationsErrorId)
    assert.equal(await page.locator('.admin-nav-item.active').count(),1)
    await page.getByRole('searchbox',{name:'Поиск диагностики',exact:true}).fill(operationsJob.id);await expect(page.locator('[data-admin-record]')).toHaveCount(1)
    await page.getByRole('combobox',{name:'Источник',exact:true}).click();await page.getByRole('option',{name:'Подготовка отчётов',exact:true}).click();await expect(page.locator('[data-admin-record]')).toHaveCount(1);await shot('support-report')

  })
  await check('support separates email failures and shows the safe SMTP cause and exhausted attempts',async()=>{
    await page.goto(new URL(page.url()).origin + '/admin/operations/support?' + new URLSearchParams({ search: operationsJob.id, source: 'report' }))
    const box = page.getByRole('searchbox', { name: 'Поиск диагностики', exact: true })
    const rows = page.locator('[data-admin-record]')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Подготовка отчёта')
    const emailSearch = request => {
      const { pathname, searchParams } = new URL(request.url())
      return pathname === '/api/admin/operations/support' && searchParams.get('source') === 'email' && searchParams.get('search') === user.id
    }
    const resume = await holdRequests(page, url => url.pathname === '/api/admin/operations/support')
    try {
      await Promise.all([
        page.waitForRequest(emailSearch),
        (async () => {
          await box.fill(user.id)
          await page.getByRole('combobox', { name: 'Источник', exact: true }).click()
          await page.getByRole('option', { name: 'Доставка писем', exact: true }).click()
        })(),
      ])
      await expect(box).toHaveValue(user.id)
      await expect(rows.first()).toContainText('Подготовка отчёта')
      const staleAction = rows.first().getByRole('link', { name: 'Разобрать', exact: true })
      await expect(staleAction).toBeVisible()
      assert.equal(await staleAction.evaluate(link => {
        link.focus()
        return document.activeElement === link
      }), false, 'A stale diagnostic action must not receive focus while the new filter is loading')
    } finally {
      await resume()
    }
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Доставка письма')
    await page.getByRole('link',{name:'Разобрать',exact:true}).click();await expect(page.locator('.admin-main')).toContainText('EAUTH');await expect(page.locator('.admin-main')).toContainText('7 из 7');await expect(page.locator('.admin-main')).toContainText('Почтовый сервер отклонил авторизацию');await noOverflow();await shot('email-diagnostic')
  })
  await check('large queues sort across pages and limit a batch to twenty jobs',async()=>{
    const now = Date.now()
    const jobs = Array.from({length:320},(_,index)=>({
      id: randomUUID(), userId:user.id, organizationId:org.id, status:'CANCELLED',
      input:{fixture:true}, inputHash:randomUUID().replaceAll('-','').padEnd(64,'0'),
      createdAt:new Date(now-86400000+index*1000), expiresAt:new Date(now+3600000),
    }))
    await prisma.reportExport.createMany({data:jobs})
    try {
      const url = new URL('/admin/operations/jobs',page.url())
      url.search = new URLSearchParams({organizationId:org.id,kind:'report',status:'CANCELLED',size:'50',order:'oldest'})
      await page.goto(url.href)
      const rows = page.locator('[data-admin-record]')
      const firstOnPage = index => rows.first().getByRole('checkbox',{name:'Выбрать задачу '+jobs[index].id})
      await expect(rows).toHaveCount(50)
      await expect(firstOnPage(0)).toBeVisible()
      await page.getByRole('checkbox',{name:'Выбрать задачи на странице',exact:true}).check()
      await expect(rows.locator('input:checked')).toHaveCount(20)
      await expect(rows.locator('input:disabled')).toHaveCount(30)
      await page.getByRole('button',{name:'Далее',exact:true}).click()
      await expect(firstOnPage(50)).toBeVisible()
      await expect(rows.locator('input:checked')).toHaveCount(0)
      await noOverflow()
    } finally {
      await prisma.reportExport.deleteMany({where:{id:{in:jobs.map(job=>job.id)}}})
    }
  })
  await check('job filters preserve the mounted page and retry confirmation handles failure, focus and safe requeue',async()=>{
    await nav('Фоновые задачи');await expect(page.getByRole('heading',{name:'Фоновые задачи',exact:true})).toBeVisible()
    await page.getByRole('searchbox',{name:'Поиск задач',exact:true}).fill(org.name);await expect(page.locator('[data-admin-record]')).toHaveCount(8);await shot('queue-states')
    const chooseListSetting = async (label,option,key,value) => {
      const loaded = page.waitForResponse(response => {
        const url = new URL(response.url())
        return url.pathname==='/api/admin/operations/jobs' && url.searchParams.get(key)===value && response.ok()
      })
      await page.getByRole('combobox',{name:label,exact:true}).click()
      await page.getByRole('option',{name:option,exact:true}).click()
      return (await loaded).json()
    }
    const ordered = await chooseListSetting('Порядок','Больше попыток','order','attempts')
    const attempts = ordered.items.map(item=>item.attempts)
    assert.ok(new Set(attempts).size>1, 'Expected jobs with different attempt counts')
    assert.deepEqual(attempts,[...attempts].sort((a,b)=>b-a))
    const resized = await chooseListSetting('Строк на странице','50','size','50')
    assert.equal(resized.pageSize,50)
    await expect(page.getByRole('searchbox',{name:'Поиск задач',exact:true})).toHaveValue(org.name)
    const firstJob = page.locator('[data-admin-record]').first()
    await firstJob.getByRole('button',{name:'Подробнее',exact:true}).click()
    await expect(page.locator('.admin-row-detail')).toContainText('Попытки')
    await noOverflow()
    await shot('job-inline')
    await firstJob.getByRole('button',{name:'Свернуть',exact:true}).click()
    await expect(page.locator('.admin-row-detail')).toHaveCount(0)
    await page.getByRole('searchbox',{name:'Поиск задач',exact:true}).fill('Нет такой организации');await expect(page.locator('[data-admin-record]')).toHaveCount(0);await expect(page.locator('.admin-list-summary').first()).toContainText('Найдено задач: 0')
    await page.getByRole('searchbox',{name:'Поиск задач',exact:true}).fill(operationsJob.id);await page.getByRole('button',{name:'Найти',exact:true}).click();await expect(page.locator('[data-admin-record]')).toHaveCount(1)
    await page.locator('.admin-main').evaluate(node=>node.dataset.preserved='yes');await page.getByRole('combobox',{name:'Период',exact:true}).click();await page.getByRole('option',{name:'Вся доступная история',exact:true}).click();await expect(page.locator('[data-admin-record]')).toHaveCount(1);assert.equal(await page.locator('.admin-main').getAttribute('data-preserved'),'yes');assert.equal(await page.locator('.admin-loading').count(),0)
    await page.locator(`a[href="/admin/operations/jobs/report/${operationsJob.id}"]`).click();await expect(page.getByRole('heading',{name:'Диагностика задачи',exact:true})).toBeVisible();await noOverflow();await shot('job')
    await page.getByRole('button',{name:'Повторить подготовку',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Повторить подготовку отчёта?',exact:true});await expect(dialog).toBeVisible();for(let i=0;i<6;i++){await page.keyboard.press('Tab');assert(await dialog.evaluate(node=>node.contains(document.activeElement)))}await noOverflow();await shot('retry')
    const initialSize=page.viewportSize()
    if(initialSize.width<600){await page.setViewportSize({width:844,height:390});const bounds=await dialog.boundingBox();assert(bounds&&bounds.y>=0&&bounds.y+bounds.height<=391,'Retry dialog fits landscape viewport');await dialog.evaluate(node=>node.scrollTop=node.scrollHeight);await expect(dialog.getByRole('button',{name:'Повторить подготовку',exact:true})).toBeInViewport();await shot('retry-landscape');await page.setViewportSize(initialSize)}
    await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(page.getByRole('button',{name:'Повторить подготовку',exact:true})).toBeFocused();assert.equal(await page.evaluate(()=>document.body.style.overflow),'','Closing an action restores scrolling after PIN unlock')
    await page.getByRole('button',{name:'Повторить подготовку',exact:true}).click();const endpoint='**/api/admin/operations/jobs/report/'+operationsJob.id+'/retry'
    await page.route(endpoint,route=>route.fulfill({status:503,json:{code:'DATABASE_BUSY',errorId:operationsErrorId,message:'Сервис занят. Повторите попытку немного позже.'}}))
    await dialog.getByRole('button',{name:'Повторить подготовку',exact:true}).click();await expect(dialog.getByRole('alert')).toBeVisible();await expect(dialog.getByRole('button',{name:'Повторить подготовку',exact:true})).toBeEnabled();assert.equal((await prisma.reportExport.findUniqueOrThrow({where:{id:operationsJob.id}})).status,'FAILED');await page.unroute(endpoint)
    await dialog.getByRole('button',{name:'Повторить подготовку',exact:true}).click();await expect(dialog).not.toBeVisible();await expect(page.locator('.admin-notice')).toContainText('Задача возвращена в очередь');await expect(page.locator('.admin-main')).toContainText('В очереди')
    const job=await prisma.reportExport.findUniqueOrThrow({where:{id:operationsJob.id}});assert.equal(job.status,'PENDING');assert.equal(job.attempts,1);assert.equal(+job.expiresAt,+operationsJob.expiresAt);await shot('requeued')
  })
  await check('server PIN lock removes an open operations dialog and prevents its write',async()=>{
    await prisma.reportExport.update({where:{id:operationsJob.id},data:{status:'FAILED',errorCode:'EXPORT_FAILED'}});await page.reload();await expect(page.getByRole('button',{name:'Повторить подготовку',exact:true})).toBeVisible();await page.getByRole('button',{name:'Повторить подготовку',exact:true}).click()
    const action=page.getByRole('dialog',{name:'Повторить подготовку отчёта?',exact:true}).getByRole('button',{name:'Повторить подготовку',exact:true});await action.focus()
    await databasePool.query("UPDATE staffly_admin.sessions SET activity_at=now()-interval '6 minutes' WHERE user_id=$1 AND revoked_at IS NULL",[user.id])
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog',{name:'Панель заблокирована',exact:true})).toBeVisible();await expect(page.getByRole('dialog',{name:'Повторить подготовку отчёта?',exact:true})).toHaveCount(0);assert.equal((await prisma.reportExport.findUniqueOrThrow({where:{id:operationsJob.id}})).status,'FAILED')
    await expect(page.locator('.admin-main')).not.toContainText(operationsJob.id);await expect(page.getByRole('textbox',{name:'PIN-код',exact:true})).toBeFocused();await page.keyboard.type(pin);await expect(page.getByRole('heading',{name:'Диагностика задачи',exact:true})).toBeVisible()
    const protectedApi=await context.request.get(new URL(page.url()).origin+'/api/admin/operations/jobs',{headers:{Authorization:'Bearer made-up'}});assert.equal(protectedApi.status(),401)
  })
}
