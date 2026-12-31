import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { waitForCompletedRequest } from './admin-requests.mjs'
export async function checkService({page,check,expect,prisma,databasePool,user,org,hash,password,codes,email,noOverflow,shot}){
 const origin=new URL(page.url()).origin,open=async(path)=>{await page.goto(origin+'/admin'+path);await expect(page.locator('.admin-page-head h1')).toBeVisible();await noOverflow()},target=await prisma.user.create({data:{email:'service-ui-'+randomUUID()+'@example.test',firstName:'Елена',lastName:'Поддержки',emailVerifiedAt:new Date(),passwordHash:hash}}),session=await prisma.authSession.create({data:{userId:target.id,refreshTokenHash:randomUUID().replaceAll('-','').padEnd(64,'a'),idleExpiresAt:new Date(Date.now()+86400000),absoluteExpiresAt:new Date(Date.now()+30*86400000),userAgent:'Chrome on a synthetic support test device'}})
 const reason=async value=>page.getByRole('textbox',{name:'Причина',exact:true}).fill(value)
 const choose=async(label,value)=>{await page.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click()}
 const confirm=async()=>{
  await page.getByRole('button',{name:'Предпросмотр',exact:true}).click();await expect(page.getByRole('region',{name:'Предпросмотр последствий',exact:true})).toBeVisible();await page.getByRole('button',{name:'Перейти к подтверждению',exact:true}).click();await expect(page.getByLabel('Пароль вашего аккаунта',{exact:true})).toBeVisible()
  await databasePool.query("UPDATE staffly_admin.action_challenges SET created_at=now()-interval '2 minutes',expires_at=now()+interval '1 minute' WHERE user_id=$1",[user.id]);await databasePool.query('DELETE FROM auth_attempt_limits');await databasePool.query('UPDATE api_rate_limits SET hits=0')
  await page.getByLabel('Пароль вашего аккаунта',{exact:true}).fill(password);await page.getByRole('button',{name:'Получить код',exact:true}).click();await expect(page.getByRole('textbox',{name:'Код из письма',exact:true})).toBeVisible();await page.getByRole('textbox',{name:'Код из письма',exact:true}).fill(codes.get(email));await page.getByRole('button',{name:'Подтвердить действие',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0)
 }
 const tomorrow=new Date(Date.now()+10800000+86400000).toISOString().slice(0,10)
 const date = async (label, day, time) => {
  await page.getByRole('button', { name: new RegExp('^' + label + ' дата') }).click()
  const calendar = page.getByRole('dialog', { name: 'Выбор даты', exact: true })
  await expect(calendar).toBeVisible()
  const firstDay = await calendar.locator('[data-date]').first().getAttribute('data-date')
  const visibleMonth = firstDay.slice(0, 7)
  const targetMonth = day.slice(0, 7)
  if (visibleMonth !== targetMonth) {
   const name = visibleMonth < targetMonth ? 'Следующий месяц' : 'Предыдущий месяц'
   await calendar.getByRole('button', { name, exact: true }).click()
  }
  await calendar.locator('[data-date="' + day + '"]').click()
  await page.getByRole('textbox', { name: label + ' время', exact: true }).fill(time)
 }
 await check('service UI: account state and selected ordinary-session revocation use a preview and fresh confirmation',async()=>{
  await open('/users/'+target.id+'/service');await expect(page.getByRole('heading',{name:'Обслуживание аккаунта',exact:true})).toBeVisible();await expect(page.locator('.admin-main')).toContainText(target.email);await page.getByRole('button',{name:'Завершить этот сеанс',exact:true}).click();await reason('Пользователь попросил завершить этот сеанс');await confirm();await expect(page.locator('.admin-main')).toContainText('Действующих сеансов нет.');assert((await prisma.authSession.findUnique({where:{id:session.id}})).revokedAt);await shot('service-account')
 })
 await check('service UI: support directs recovery through the ordinary flow without changing the password',async()=>{
  await page.getByRole('button',{name:'Направить восстановление',exact:true}).click();await reason('Помощь со входом по обращению пользователя');await confirm();await expect(page.getByRole('status')).toContainText('Направление поставлено в очередь');assert.equal(await prisma.passwordResetToken.count({where:{userId:target.id}}),0)
 })
 await check('service UI: organization suspension and resumption show participants, files, queue and subscription consequences',async()=>{
  await open('/organizations/'+org.id+'/service')
  await expect(page.getByText('Подключение без оплаты', { exact: true })).toBeVisible()
  await noOverflow()
  await page.getByRole('button',{name:'Приостановить организацию',exact:true}).click();await reason('Проверяем рабочее пространство по обращению');await page.getByRole('button',{name:'Предпросмотр',exact:true}).click();await expect(page.getByRole('region',{name:'Предпросмотр последствий',exact:true})).toContainText('Файлы');await shot('service-suspension-preview');await page.getByRole('button',{name:'Перейти к подтверждению',exact:true}).click();await databasePool.query("UPDATE staffly_admin.action_challenges SET created_at=now()-interval '2 minutes',expires_at=now()+interval '1 minute' WHERE user_id=$1",[user.id]);await databasePool.query('DELETE FROM auth_attempt_limits');await page.getByLabel('Пароль вашего аккаунта',{exact:true}).fill(password);await page.getByRole('button',{name:'Получить код',exact:true}).click();await expect(page.getByRole('textbox',{name:'Код из письма',exact:true})).toBeVisible();await page.getByRole('textbox',{name:'Код из письма',exact:true}).fill(codes.get(email));await page.getByRole('button',{name:'Подтвердить действие',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'Возобновить организацию',exact:true})).toBeVisible();await page.getByRole('button',{name:'Возобновить организацию',exact:true}).click();await reason('Проверка завершена, доступ можно вернуть');await confirm();await expect(page.getByRole('button',{name:'Приостановить организацию',exact:true})).toBeVisible()
 })
 await check('service UI: temporary plan shows quotas and result and can be revoked without touching purchases',async()=>{
  const purchases=await prisma.subscriptionPurchase.count({where:{organizationId:org.id}});await page.getByRole('button',{name:'Изменить временный тариф',exact:true}).click();await choose('Временный тариф','Команда');await reason('Временный доступ согласован поддержкой');await confirm();await expect(page.locator('.admin-main')).toContainText('Команда · действует');assert.equal(await prisma.subscriptionPurchase.count({where:{organizationId:org.id}}),purchases);await page.getByRole('button',{name:'Изменить временный тариф',exact:true}).click();await page.getByLabel('Снять временный доступ',{exact:true}).check();await reason('Временная корректировка доступа завершена');await confirm();await expect(page.locator('.admin-main')).toContainText('Не назначен');await shot('service-organization')
 })
 await check('service UI: effective-access diagnosis accepts short account and organization numbers and shows concrete steps',async()=>{
  await open('/operations/access');await page.getByRole('textbox',{name:'Пользователь · ID',exact:true}).fill(String(user.publicId));await page.getByRole('textbox',{name:'Организация · ID',exact:true}).fill(String(org.publicId));await page.getByRole('button',{name:'Проверить доступ',exact:true}).click();await expect(page.getByRole('heading',{name:'Результат проверки',exact:true})).toBeVisible();await expect(page.locator('.admin-diagnostic-steps')).toContainText('Итоговая роль разрешает действие');await shot('service-access')
  await expect(page.locator('.admin-diagnostic-context')).toContainText(String(org.publicId))
  const organizationField = page.getByRole('textbox', { name: 'Организация · ID', exact: true })
  await organizationField.fill('999999999')
  await expect(page.getByText('Действие разрешено', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Проверить доступ', exact: true }).click()
  await expect(page.locator('.admin-diagnostic-steps')).toContainText('Организация не найдена')
  await expect(page.getByText('Доступ ограничен', { exact: true })).toBeVisible()

  const completed = Promise.withResolvers()
  const received = Promise.withResolvers()
  const release = Promise.withResolvers()
  const endpoint = '**/api/admin/service/access-diagnostic'
  const hold = async route => {
    try {
      const response = await route.fetch()
      received.resolve(response.status())
      await release.promise
      await route.fulfill({ response }).catch(() => undefined)
    } catch (error) {
      received.reject(error)
    } finally { completed.resolve() }
  }
  await page.route(endpoint, hold, { times: 1 })
  try {
    await organizationField.fill(String(org.publicId))
    await page.getByRole('button', { name: 'Проверить доступ', exact: true }).click()
    assert.equal(await received.promise, 200)
    await organizationField.fill('999999999')
    await page.getByRole('button', { name: 'Проверить доступ', exact: true }).click()
    await expect(page.getByText('Доступ ограничен', { exact: true })).toBeVisible()
    release.resolve()
    await completed.promise
    await expect(page.getByText('Действие разрешено', { exact: true })).toHaveCount(0)
  } finally {
    release.resolve()
    await page.unroute(endpoint, hold)
  }
 })
 await check('service UI: skipped mail has disabled actions and a reason', async () => {
  const job = await prisma.emailDelivery.create({ data: {
   userId: user.id, organizationId: org.id, sourceKey: randomUUID(), sourceKind: 'REQUEST', category: 'REQUEST', status: 'SKIPPED',
  } })
  await open('/operations/jobs/email/' + job.id)
  await expect(page.getByRole('button', { name: 'Повторить задачу', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Отменить задачу', exact: true })).toBeDisabled()
  await expect(page.locator('.admin-queue-actions')).toContainText('Задача уже завершена')
 })
 await check('service UI: pending-report cancellation has an individual batch result and visible attempt history',async()=>{
  const job=await prisma.reportExport.create({data:{userId:user.id,organizationId:org.id,input:{fixture:true},inputHash:randomUUID().replaceAll('-','').padEnd(64,'c'),status:'PENDING',expiresAt:new Date(Date.now()+3600000)}})
  await open('/operations/jobs?search='+job.id+'&status=PENDING')
  const queue = page.getByRole('region', { name: 'Сводка очередей' })
  await expect(queue).toContainText('Запланированы')
  await expect(queue).toContainText('В работе')
  const selectPage = page.getByRole('checkbox', { name: 'Выбрать задачи на странице', exact: true })
  const task = page.getByRole('checkbox', { name: 'Выбрать задачу ' + job.id, exact: true })
  await expect(selectPage).toBeVisible()
  await selectPage.check()
  await expect(task).toBeChecked()
  const setStatus = async status => {
    await prisma.reportExport.update({where:{id:job.id},data:{status}})
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
  }
  await setStatus('FAILED')
  await expect(task).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Отменить выбранные',exact:true})).toBeDisabled()
  await setStatus('PENDING')
  await expect(task).toBeVisible()
  await expect(task).not.toBeChecked()
  await choose('Состояние','Все состояния')
  await expect(page.locator('.admin-read-pending')).toHaveCount(0)
  await selectPage.check()
  await selectPage.uncheck()
  await expect(task).not.toBeChecked()
  await noOverflow()
  await page.getByRole('checkbox',{name:'Выбрать задачу '+job.id,exact:true}).check();await page.getByRole('button',{name:'Отменить задачу',exact:true}).click();await reason('Выгрузка больше не требуется пользователю');await confirm();await expect(page.locator('.admin-main')).toContainText('Результат обработки группы');await expect(page.locator('.admin-main')).toContainText('Отменена');assert.equal((await prisma.reportExport.findUniqueOrThrow({where:{id:job.id}})).status,'CANCELLED');await page.getByRole('link',{name:'Диагностика',exact:true}).click();await page.getByRole('button',{name:'История попыток',exact:true}).click();await expect(page.locator('.admin-main')).toContainText('ADMIN_CANCELLED');await noOverflow();await shot('service-queue-history')
 })
 await check('service UI: scheduled account cleanup shows its owner and reason after a protected hold',async()=>{
  const job=await prisma.dataDeletion.create({data:{kind:'ACCOUNT',subjectId:target.id,dueAt:new Date(Date.now()+31*86400000)}})
  await open('/operations/maintenance?tab=cleanup&search='+job.id);await page.getByRole('button',{name:'Приостановить',exact:true}).click();await reason('Согласование сроков хранения ещё не завершено');await confirm();await expect(page.locator('.admin-main')).toContainText('Приостановлено');assert.equal((await prisma.dataDeletion.findUniqueOrThrow({where:{id:job.id}})).hold,true);await shot('service-cleanup')
 })
 await check('service UI: backup schedule uses a named owner, next runs and separate database/files/deletion states',async()=>{
  await open('/operations/maintenance?tab=backups');await expect(page.locator('.admin-main')).toContainText('Полный комплект не подтверждён');await page.getByRole('button',{name:'Настроить расписание',exact:true}).click();await page.getByRole('spinbutton',{name:'Создание каждые, мин.',exact:true}).fill('720');await reason('Уточняем интервалы резервирования сервиса');await confirm();await expect(page.locator('.admin-main')).toContainText('Каждые 720 мин.');await expect(page.locator('.admin-main')).toContainText('Независимый реестр удалений');await shot('service-backups')
 })
 await check('service UI: maintenance windows use custom dates, publish an announcement and remain planned until checks pass',async()=>{
  await open('/operations/maintenance?tab=release');await page.getByRole('button',{name:'Запланировать обслуживание',exact:true}).click();await date('Начало работ',tomorrow,'12:00');await date('Окончание работ',tomorrow,'14:00');await page.getByRole('textbox',{name:'Объявление пользователям',exact:true}).fill('Плановая проверка сервиса по расписанию');await reason('Плановое окно обслуживания подготовлено');await confirm();await expect(page.locator('.admin-main')).toContainText('Плановая проверка сервиса по расписанию');await expect(page.locator('.admin-main')).toContainText('Запланировано');await shot('service-release')
 })
 await check('service UI: public content has a saved draft, a safe live preview, an explicit review and confirmed publication',async()=>{
  await open('/operations/maintenance?tab=content');const title='Сервис проверен '+randomUUID().slice(0,8),body='## Рабочие сообщения\n\nТестовая публикация из редактора админки.';await page.getByRole('textbox',{name:'Заголовок',exact:true}).fill(title);await page.getByRole('textbox',{name:'Текст · Markdown',exact:true}).fill(body);await page.getByRole('button',{name:'Сохранить черновик',exact:true}).click();await expect(page.locator('.admin-main')).toContainText('Версия сохранена');await page.getByRole('button',{name:'Предпросмотр',exact:true}).click();await expect(page.getByRole('region',{name:'Предпросмотр публикации',exact:true})).toContainText('Рабочие сообщения');await page.getByLabel('Проверены текст, ссылки и дата вступления в силу',{exact:true}).check();await page.getByRole('button',{name:'Зафиксировать проверку',exact:true}).click();await expect(page.getByRole('button',{name:'Версия проверена',exact:true})).toBeVisible();await page.getByRole('button',{name:'Опубликовать эту версию',exact:true}).click();await reason('Проверенный текст готов к публичной публикации');await confirm();const response=await page.request.get(origin+'/api/public/content/home');assert.equal(response.status(),200);assert.equal((await response.json()).title,title);await shot('service-content')
  const publicPage=await page.context().newPage();try{await publicPage.goto(origin+'/');await expect(publicPage.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(publicPage.locator('.published-content')).toContainText('Тестовая публикация из редактора админки.')}finally{await publicPage.close()}
 })
 await check('service UI: a published guide reaches direct reading, full-text search, module reading and shared examples',async()=>{
  await open('/operations/maintenance?tab=content');const slug='service-guide-'+randomUUID().slice(0,8),title='Инструкция поддержки '+slug,marker='Проверяемыймаркер'+randomUUID().replaceAll('-',''),body='## Раздел проверки {#service-section}\n\n'+marker+'\n\n```staffly-example\nprofile-save\n```';await page.getByRole('textbox',{name:'Новая статья справочника · адрес',exact:true}).fill(slug);await page.getByRole('button',{name:'Создать статью',exact:true}).click();await expect(page.getByRole('textbox',{name:'Заголовок',exact:true})).toHaveValue('Новая статья');await page.getByRole('textbox',{name:'Заголовок',exact:true}).fill(title);await page.getByRole('textbox',{name:'Текст · Markdown',exact:true}).fill(body);await page.getByRole('button',{name:'Сохранить черновик',exact:true}).click();await expect(page.locator('.admin-main')).toContainText('Версия сохранена');await page.getByRole('button',{name:'Предпросмотр',exact:true}).click();await page.getByLabel('Проверены текст, ссылки и дата вступления в силу',{exact:true}).check();await page.getByRole('button',{name:'Зафиксировать проверку',exact:true}).click();await expect(page.getByRole('button',{name:'Версия проверена',exact:true})).toBeVisible();await page.getByRole('button',{name:'Опубликовать эту версию',exact:true}).click();await reason('Проверенная инструкция готова для пользователей');await confirm()
  const reader=await page.context().newPage();try{
   await reader.goto(origin+'/guide/'+slug+'#service-section');await expect(reader.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(reader.locator('#service-section')).toHaveText('Раздел проверки');await expect(reader.locator('.published-content')).toContainText(marker);await reader.getByRole('button',{name:'Увеличить: Фото и личные данные перед сохранением',exact:true}).click();await expect(reader.getByRole('dialog')).toBeVisible();await reader.getByRole('dialog').getByRole('button',{name:'Закрыть',exact:true}).click();await expect(reader.getByRole('dialog')).toHaveCount(0)
   await reader.goto(origin+'/guide?q='+marker);await expect(reader.locator('.guide-article-list a').filter({hasText:title})).toBeVisible()
   let releaseBootstrap
   const bootstrapGate = new Promise(resolve => { releaseBootstrap = resolve })
   await reader.route('**/api/auth/refresh', async route => { await bootstrapGate; await route.continue() })
   try {
    await Promise.all([
     waitForCompletedRequest(reader, origin + '/api/auth/refresh', { method: 'POST' }),
     (async () => {
      await reader.goto(origin+'/guide/category/getting-started#article-'+slug)
      const loadedArticle = reader.locator('#article-'+slug)
      await expect(loadedArticle.getByRole('heading',{name:title,exact:true})).toBeVisible()
      releaseBootstrap()
     })(),
    ])
    await reader.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
   } finally { releaseBootstrap(); await reader.unroute('**/api/auth/refresh') }
   const article=reader.locator('#article-'+slug);await expect(article.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(article.locator('.published-content')).toContainText(marker);await expect(article.locator('#'+slug+'-service-section')).toHaveText('Раздел проверки');await expect(article.getByRole('heading',{name:title,exact:true})).toBeInViewport();await shot('public-guide',reader,false)
  }finally{await reader.close()}
 })
 await check('service UI: external channel remains disabled and no secret fields or fake delivery success are shown',async()=>{
  await open('/operations/maintenance?tab=signals');await expect(page.locator('.admin-main')).toContainText('Не настроено');await expect(page.getByRole('button',{name:'Проверить доставку',exact:true})).toBeDisabled();assert.equal(await page.locator('input[type=password]').count(),0);await shot('service-signals')
 })
 await check('service UI: service reports download safe metadata with filters and generation time',async()=>{
  await open('/operations/maintenance?tab=reports');const download=page.waitForEvent('download');await page.getByRole('button',{name:'Сформировать и скачать',exact:true}).click();const file=await download;assert.equal(file.suggestedFilename(),'staffly-service-report.json');const report=JSON.parse(await readFile(await file.path(),'utf8'));assert.equal(report.format,'staffly-service-report-v1');assert(report.generatedAt);assert(report.filters.from);assert(!JSON.stringify(report).includes('private-operations-ui-marker'));await expect(page.getByRole('status')).toContainText('Сформировано');await shot('service-report')
 })
 await check('service UI: an untouched action form closes on the backdrop without leaving a stuck overlay',async()=>{
  await open('/operations/maintenance?tab=backups');await page.getByRole('button',{name:'Настроить расписание',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.locator('.admin-ops-overlay').click({position:{x:4,y:4}});await expect(page.getByRole('dialog')).toHaveCount(0);assert.equal(await page.evaluate(()=>document.body.style.overflow),'')
 })
 await check('service UI: maintenance, account and permission screens remain accessible',async()=>{
  for(const route of ['/users/'+target.id+'/service','/organizations/'+org.id+'/service','/operations/access','/operations/maintenance?tab=backups','/operations/maintenance?tab=cleanup','/operations/maintenance?tab=release','/operations/maintenance?tab=content','/operations/maintenance?tab=signals','/operations/maintenance?tab=reports']){
   await databasePool.query('UPDATE api_rate_limits SET hits=0');await open(route);const result=await new AxeBuilder({page}).include('.admin-main').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],route)
  }
 })
}
