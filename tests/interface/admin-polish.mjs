import assert from 'node:assert/strict'
import path from 'node:path'
import AxeBuilder from '@axe-core/playwright'

export async function checkPolish({page,nav,check,expect,user,org,operationsJob,shot,noOverflow,output,tag}){
 const viewport=page.viewportSize(),records=()=>page.locator('[data-admin-record]'),snapshot=async name=>{await page.screenshot({path:path.join(output,'polish-'+tag+'-'+name+'.png'),fullPage:false})}
 const choose=async(label,value)=>{await page.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click()}
 await check('polish: header has an inline search and no release badges or decorative arrows',async()=>{
  await expect(page.locator('.admin-environment,kbd')).toHaveCount(0);await expect(page.getByRole('button',{name:/^К /})).toHaveCount(0)
  const search=page.getByRole('searchbox',{name:'Поиск по сервису',exact:true});await expect(search).toBeVisible();const box=await search.boundingBox();assert(box.width>=(viewport.width<740?200:300));await noOverflow();await snapshot('header')
 })
 await check('polish: grouped search opens below the field, supports keys and closes outside without a modal',async()=>{
  const search=page.getByRole('searchbox',{name:'Поиск по сервису',exact:true}),results=page.getByRole('region',{name:'Результаты поиска',exact:true});await search.fill(String(user.publicId));await expect(results).toBeVisible();await expect(results).toContainText('Пользователь №'+user.publicId);await expect(page.getByRole('dialog')).toHaveCount(0);assert.equal(await page.evaluate(()=>document.body.style.overflow),'');await page.keyboard.press('ArrowDown');assert(await results.evaluate(node=>node.contains(document.activeElement)));await page.keyboard.press('Escape');await expect(results).not.toBeVisible();await expect(search).toBeFocused();await search.click();await expect(results).toBeVisible();await snapshot('search');await page.locator('.admin-topbar').click({position:{x:6,y:6}});await expect(results).not.toBeVisible();await search.fill('no-such-'+Date.now());await expect(results).toContainText('Ничего не найдено');await search.fill('');await expect(results).not.toBeVisible();await noOverflow()
 })
 await check('polish: every navigation size stays fixed and never scrolls internally',async()=>{
  for(const size of [{width:1600,height:900},{width:1366,height:768},{width:1280,height:720},{width:320,height:568},{width:844,height:390}]){
   await page.setViewportSize(size);const compact=size.width<=1050||size.height<700;await expect(page.locator('.admin-root').first()).toHaveClass(compact?/has-compact-navigation/:/^(?!.*has-compact-navigation)/)
   if(compact){await page.getByRole('button',{name:'Открыть навигацию',exact:true}).click();const sheet=page.getByRole('dialog',{name:'Навигация администратора',exact:true});await expect(sheet).toBeVisible();for(const group of ['Мониторинг','Операции','Управление']){await sheet.getByRole('tab',{name:group,exact:true}).click();assert(await sheet.evaluate(node=>node.scrollHeight<=node.clientHeight+2));await expect(sheet.getByRole('button',{name:'Выйти из панели',exact:true})).toBeInViewport()}await snapshot('navigation-'+size.width);await page.keyboard.press('Escape');await expect(sheet).not.toBeVisible()}
   else{const side=page.locator('.admin-sidebar'),before=await side.boundingBox();assert(await side.evaluate(node=>node.scrollHeight<=node.clientHeight+2));await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));const after=await side.boundingBox();assert(Math.abs(before.y-after.y)<1);await expect(side.getByRole('button',{name:'Выйти из панели',exact:true})).toBeInViewport()}
   await noOverflow()
  }
  await page.setViewportSize(viewport);await expect(page.locator('.admin-root').first()).toHaveClass(viewport.width<=1050?/has-compact-navigation/:/^(?!.*has-compact-navigation)/);await page.evaluate(()=>window.scrollTo(0,0))
 })
 await check('polish: back buttons return to a named parent list and are absent on module roots',async()=>{
  await nav('Организации');await expect(page.getByRole('button',{name:/^К /})).toHaveCount(0);await page.getByRole('searchbox',{name:'Поиск организаций',exact:true}).fill(org.name);await expect(records()).toHaveCount(1);await page.locator(`a.admin-btn[href="/admin/organizations/${org.id}"]`).click();await expect(page.getByRole('button',{name:/^К /})).toContainText('К организациям');await page.getByRole('button',{name:/^К /}).click();await expect(page.getByRole('searchbox',{name:'Поиск организаций',exact:true})).toHaveValue(org.name);await expect(page.getByRole('button',{name:/^К /})).toHaveCount(0);await nav('Фоновые задачи');await expect(page.getByRole('button',{name:/^К /})).toHaveCount(0);await page.getByRole('searchbox',{name:'Поиск задач',exact:true}).fill(operationsJob.id);await expect(records()).toHaveCount(1);await records().getByRole('link',{name:'Диагностика',exact:true}).click();await expect(page.getByRole('button',{name:/^К /})).toContainText('К фоновым задачам');await page.getByRole('button',{name:/^К /}).click();await expect(page.getByRole('searchbox',{name:'Поиск задач',exact:true})).toHaveValue(operationsJob.id)
 })
 await check('polish: help is contextual and obvious headings, counters and filters have no generic tips',async()=>{
  for(const module of ['Организации','Пользователи','События']){await nav(module);await expect(page.locator('.admin-main .staffly-help')).toHaveCount(0)}await nav('Фоновые задачи');await expect(page.locator('.admin-page-head .staffly-help,.admin-stats .staffly-help')).toHaveCount(0);await expect(page.locator('.admin-filter-block .staffly-help')).toHaveCount(1);await expect(page.locator('.admin-ops-intro')).toHaveCount(0);await expect(page.locator('details')).toHaveCount(0);const tip=page.getByRole('button',{name:'Где взять номер задачи?',exact:true});await tip.click();await expect(page.getByRole('tooltip')).toContainText('ID выгрузки');await snapshot('help');await page.locator('.admin-topbar').click({position:{x:6,y:6}});await expect(page.getByRole('tooltip')).toHaveCount(0);assert((await page.locator('.admin-page-head,.admin-filter-block,.admin-list-summary,.admin-stats').allInnerTexts()).join(' ').length<1000,'Guidance stays concise independently of the number of task records');await noOverflow();await snapshot('jobs')
 })
 await check('polish: custom calendar and time fields replace browser date controls and dismiss outside',async()=>{
  await nav('Поддержка');await choose('Период','Точный интервал');assert.equal(await page.locator('input[type=date],input[type=datetime-local],input[type=time]').count(),0)
  for(const side of ['С','По']){await page.getByRole('button',{name:side+' дата (МСК)',exact:true}).click();const calendar=page.getByRole('dialog',{name:'Выбор даты',exact:true});await expect(calendar).toBeVisible();await calendar.locator('[data-date]').first().click();await expect(calendar).not.toBeVisible();await page.getByRole('textbox',{name:side+' время (МСК)',exact:true}).fill(side==='С'?'10:00':'11:00')}
  const date=page.locator('.admin-exact-period .staffly-date button').first();await date.click();await expect(page.getByRole('dialog',{name:'Выбор даты',exact:true})).toBeVisible();await page.locator('.admin-topbar').click({position:{x:6,y:6}});await expect(page.getByRole('dialog',{name:'Выбор даты',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Применить интервал',exact:true}).click();await expect(page).toHaveURL(/from=/);await expect(page.locator('.admin-active-filters')).toContainText('10:00');await snapshot('dates');await noOverflow()
 })
 await check('polish: removing the last date restores the preset and history restores the interval',async()=>{
  await page.getByRole('button',{name:/^Убрать фильтр: С:/}).click()
  await expect(page.locator('.admin-exact-period')).toBeVisible()
  await page.getByRole('button',{name:/^Убрать фильтр: По:/}).click()
  await expect(page.locator('.admin-exact-period')).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('textbox',{name:'По время (МСК)'})).toHaveValue('11:00')
  const before = page.url()
  await page.getByRole('textbox',{name:'По время (МСК)'}).fill('24:00')
  await page.getByRole('button',{name:'Применить интервал',exact:true}).click()
  await expect(page.locator('.admin-exact-period [role="alert"]')).toBeVisible()
  assert.equal(page.url(), before)
  await page.goForward()
  await expect(page.locator('.admin-exact-period')).toHaveCount(0)
 })
 await check('polish: event details float without changing the row width and close outside',async()=>{
  await nav('События')
  // During navigation the previous module can still have visible data rows.
  await expect(page.getByRole('heading', { name: 'События сервиса', exact: true })).toBeVisible()
  const details = page.getByRole('button', { name: 'Детали', exact: true })
  const firstEvent = records().filter({ has: details }).first()
  await expect(firstEvent).toBeVisible()
  const key = await firstEvent.getAttribute('data-admin-record')
  assert.ok(key, 'The event must have a stable record key')
  const record = page.locator('[data-admin-record="' + key + '"]')
  const before = await record.boundingBox()
  await record.getByRole('button', { name: 'Детали', exact: true }).click()
  const pop = page.getByRole('region', { name: 'Детали', exact: true })
  await expect(pop).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')))
  await expect(pop).toBeInViewport()
  await expect(pop.locator('.copy-reference')).not.toHaveCount(0)
  const after = await record.boundingBox()
  assert.ok(Math.abs(before.width-after.width)<1 && Math.abs(before.height-after.height)<1,
    'Opening the event popover changed the row dimensions: ' + JSON.stringify({ before, after }))
  await snapshot('event-details')
  await noOverflow()
  await page.locator('.admin-topbar').click({ position: { x: 6, y: 6 } })
  await expect(pop).not.toBeVisible()
  assert.equal(await page.locator('summary').count(), 0)
 })
 await check('polish: opening and closing use transitions and respect reduced motion',async()=>{await page.emulateMedia({reducedMotion:'no-preference'});try{await nav('События');await records().first().getByRole('button',{name:'Детали',exact:true}).click();const popup=page.getByRole('region',{name:'Детали',exact:true});await expect(popup).toBeVisible();assert((await popup.evaluate(node=>getComputedStyle(node).animationName)).includes('admin-popover-in'));await page.locator('.admin-topbar').click({position:{x:6,y:6}});await expect(popup).not.toBeVisible()}finally{await page.emulateMedia({reducedMotion:'reduce'})}})
 await check('polish: inline disclosures animate with no native markers and modals close on the backdrop',async()=>{
  await nav('Безопасность');const policy=page.locator('.admin-security-policy');await policy.getByRole('button',{name:'Политика доступа и защиты',exact:true}).click();await expect(policy.locator('.admin-disclosure-grid')).toHaveAttribute('aria-hidden','false');await policy.getByRole('button',{name:'Политика доступа и защиты',exact:true}).click();await expect(policy.locator('.admin-disclosure-grid')).toHaveAttribute('aria-hidden','true');await nav('Оповещения');await page.getByRole('tab',{name:'Правила',exact:true}).click();await page.getByRole('button',{name:'Настроить правило',exact:true}).first().click();await expect(page.getByRole('dialog')).toBeVisible();await page.locator('.admin-ops-overlay').click({position:{x:2,y:2}});await expect(page.getByRole('dialog')).toHaveCount(0);await nav('Резервные копии');await page.getByRole('button',{name:'Как восстановить данные',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.locator('.admin-ops-overlay').click({position:{x:2,y:2}});await expect(page.getByRole('dialog')).toHaveCount(0)
 })
 await check('polish: zero and partial observations remain readable without missing-data bands',async()=>{
  const pattern='**/api/admin/monitoring/overview**';await page.route(pattern,async route=>{const response=await route.fetch(),data=await response.json(),start=Date.now()-1800000,at=i=>new Date(start+i*300000).toISOString();data.startedAt=at(0);data.historyRange={from:at(0),to:at(6),stepMs:300000};data.history=[{at:at(0),users:0,organizations:0},{at:at(1),users:0,organizations:0,incomplete:true},{at:at(2),users:1,organizations:1,incomplete:true},{at:at(3),users:null,organizations:null},{at:at(4),users:null,organizations:null},{at:at(5),users:0,organizations:0},{at:at(6),users:0,organizations:0}];await route.fulfill({response,json:data})})
  try{await nav('Обзор');await expect(page.locator('.admin-chart-bridge').first()).toBeAttached();await expect(page.locator('.admin-chart-line.is-provisional').first()).toBeAttached();await expect(page.locator('.admin-chart-gap-band,.admin-chart-coverage')).toHaveCount(0);await expect(page.locator('.admin-chart-history-note')).toContainText('Неполная история');const chart=page.getByRole('slider').first();await chart.focus();await page.keyboard.press('Home');await expect(page.locator('.admin-chart-tooltip')).toContainText('0');await chart.scrollIntoViewIfNeeded();await snapshot('chart');await noOverflow()}finally{await page.unroute(pattern)}
 })
 await check('polish: colors, controls and links remain accessible after visual simplification',async()=>{
  await nav('Фоновые задачи');await expect(records().first()).toBeVisible();const audit=await new AxeBuilder({page}).include('.admin-root').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.deepEqual(audit.violations.map(v=>({id:v.id,nodes:v.nodes.slice(0,4).map(n=>({target:n.target,summary:n.failureSummary}))})),[]);await noOverflow();await shot('polish-final')
 })
}
