import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { mkdtemp,rm } from 'node:fs/promises'
import os from 'node:os'
export async function checkManagement({page,nav,expect,check,shot,noOverflow,prisma,databasePool,password,hash,codes,email,userId,parentPage,origin,org}){
 const candidateEmail=`candidate-${randomUUID()}@example.test`,person=await prisma.user.create({data:{email:candidateEmail,passwordHash:hash,emailVerifiedAt:new Date(),firstName:'Мария',lastName:'Лебедева'}})
 await databasePool.query('UPDATE staffly_admin.management_state SET alerts_checked_at=NULL WHERE id=1');await databasePool.query('SELECT public.platform_reconcile_admin_alerts()')
 const age=()=>databasePool.query("UPDATE staffly_admin.action_challenges SET created_at=now()-interval '2 minutes',expires_at=now()+interval '1 minute' WHERE user_id=$1",[userId])
 async function confirm({wrong=false}={}){
  const dialog=page.getByRole('dialog');await expect(dialog.getByLabel('Пароль вашего аккаунта',{exact:true})).toBeFocused();await dialog.getByLabel('Пароль вашего аккаунта',{exact:true}).fill(password);await dialog.getByRole('button',{name:'Получить код',exact:true}).click();const code=dialog.getByLabel('Код из письма',{exact:true});await expect(code).toBeFocused();assert.equal(await code.getAttribute('type'),'text');assert.equal(await code.getAttribute('autocomplete'),'off')
  if(wrong){await code.fill(codes.get(email)==='000000'?'111111':'000000');await dialog.getByRole('button',{name:'Подтвердить действие',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('Осталось попыток: 4')}
  await code.fill(codes.get(email));await dialog.getByRole('button',{name:'Подтвердить действие',exact:true}).click();await expect(dialog).toHaveCount(0)
 }
 await check('all four management pages use the shared controls and fit the viewport',async()=>{
  for(const title of ['Безопасность','Резервные копии','Администраторы','Оповещения']){await nav(title);await expect(page.locator('.admin-page-head h1')).toHaveText(title);await noOverflow();await shot('management-'+({'Безопасность':'security','Резервные копии':'backups','Администраторы':'administrators','Оповещения':'alerts'}[title]))}
 })
 await check('returning from alert rules to the active list reuses loaded data', async () => {
  await nav('Оповещения')
  const search = page.getByRole('searchbox', { name: 'Поиск оповещений', exact: true })
  const pending = page.locator('.admin-read-pending')
  await expect(search).toBeVisible()
  await page.getByRole('tab', { name: 'Правила', exact: true }).click()
  await expect(page.getByRole('tabpanel', { name: 'Правила', exact: true })).toBeVisible()
  await expect(pending).toHaveCount(0)

  const alertList = url => url.pathname === '/api/admin/management/alerts'
  const responseGate = Promise.withResolvers()
  const delayedReads = []
  const delayAlertList = route => {
   const delayedRead = responseGate.promise.then(() => route.continue())
   delayedReads.push(delayedRead)
   return delayedRead
  }
  await page.route(alertList, delayAlertList)
  try {
   await page.getByRole('tab', { name: 'Активные', exact: true }).click()
   await expect(search).toBeVisible()
   await expect(pending).toHaveCount(0)
  } finally {
   responseGate.resolve()
   await Promise.all(delayedReads)
   await page.unroute(alertList, delayAlertList)
  }
 })
 await check('all nine rule editors keep card geometry stable and show one rounded field border',async()=>{
  await nav('Оповещения');await page.getByRole('tab',{name:'Правила',exact:true}).click();const cards=page.locator('.admin-management-rule');await expect(cards).toHaveCount(9)
  const filters=page.getByRole('group',{name:'Отбор правил'})
  await filters.getByRole('button',{name:/^Обязательные/}).click()
  const required = cards.filter({has:page.getByRole('switch',{disabled:true})})
  await expect(required.first()).toBeVisible()
  await expect(page.locator('.admin-management-rule:visible')).toHaveCount(await required.count())
  await filters.getByRole('button',{name:/^Все/}).click()
  await expect(page.locator('.admin-management-rule:visible')).toHaveCount(9)
  for(let index=0;index<9;index++){
   const card=cards.nth(index),before=await card.boundingBox();await card.getByRole('button',{name:'Настроить правило',exact:true}).click();const dialog=page.getByRole('dialog'),input=dialog.getByRole('spinbutton');await expect(input).toBeFocused()
   const style=await input.evaluate(node=>{const s=getComputedStyle(node);return{border:s.borderTopWidth,radius:parseFloat(s.borderTopLeftRadius),outline:s.outlineWidth,outlineStyle:s.outlineStyle,height:node.getBoundingClientRect().height}});assert.equal(style.border,'1px');assert.equal(style.outline,'0px',JSON.stringify(style));assert(style.radius>=9);assert(style.height>=40)
   await input.fill('');await expect(dialog.getByRole('button',{name:'Продолжить',exact:true})).toBeDisabled();await input.fill(String(Number(await input.getAttribute('max'))+1));await expect(dialog.getByRole('button',{name:'Продолжить',exact:true})).toBeDisabled()
   const after=await card.boundingBox();assert(Math.abs(before.height-after.height)<1);await dialog.getByRole('button',{name:'Сбросить черновик',exact:true}).click();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await noOverflow()
  }
  await page.getByRole('tab',{name:'Активные',exact:true}).click();const search=page.getByRole('searchbox',{name:'Поиск оповещений',exact:true});await search.focus();const border=await search.evaluate(node=>{const input=getComputedStyle(node),shell=getComputedStyle(node.closest('.admin-search'));return{inputOutline:input.outlineWidth,inputBorder:input.borderTopWidth,shellOutline:shell.outlineWidth,shellShadow:shell.boxShadow}});assert.equal(border.inputOutline,'0px');assert.equal(border.inputBorder,'0px');assert.equal(border.shellOutline,'0px');assert(border.shellShadow!=='none')
  if(page.viewportSize().width>1050){const a=await page.locator('.admin-main .admin-search').boundingBox(),b=await page.getByRole('button',{name:'Найти',exact:true}).boundingBox();assert(Math.abs(a.y+a.height-b.y-b.height)<3);assert(b.height>=40)}
 })
 await check('profile shows only the public user number and organization settings show the owner organization number',async()=>{
  await parentPage.goto(origin+'/app');await parentPage.getByRole('button',{name:'Открыть профиль',exact:true}).click();const profile=parentPage.locator('.topbar-popover--profile');await expect(profile).toBeVisible();await expect(profile.locator('.copy-reference code')).toHaveCount(0);await expect(profile.getByRole('link',{name:/Настройки профиля/})).toHaveAttribute('href','/app/settings');assert.doesNotMatch(await profile.innerText(),/Данные для поддержки|Последние ошибки|ID организации|Документы организации/);assert(!(await profile.innerText()).includes(userId))
  await parentPage.goto(origin+'/app/organizations/'+org.id+'/employees');await expect(parentPage.getByRole('heading',{name:'Сотрудники',exact:true})).toBeVisible();assert.equal(await parentPage.locator('.list-context').count(),0)
  await parentPage.goto(origin+'/app/organizations/'+org.id+'/settings');await expect(parentPage.getByRole('heading',{name:'Профиль организации',exact:true})).toBeVisible();await expect(parentPage.getByRole('button',{name:'Скопировать id организации',exact:true})).toBeVisible();assert(!(await parentPage.locator('main').innerText()).includes(org.id))
 })
 await check('administrator grant uses account lookup, password and single-use email confirmation with attempt feedback',async()=>{
  await nav('Администраторы');await page.getByLabel('Почта или ID пользователя',{exact:true}).fill(candidateEmail);await page.getByRole('button',{name:'Найти аккаунт',exact:true}).click();await expect(page.locator('.admin-management-person')).toContainText('Лебедева');await page.getByRole('button',{name:'Выдать доступ',exact:true}).click();await confirm({wrong:true});await expect(page.locator('[data-admin-record]').filter({has:page.locator('.copy-reference code').filter({hasText:new RegExp('^'+person.publicId+'$')})})).toContainText('Выдан');assert.equal((await databasePool.query('SELECT enabled FROM staffly_admin.accounts WHERE user_id=$1',[person.id])).rows[0].enabled,true);await noOverflow()
 })
 await check('administrator revocation is confirmed and visible in the security journal',async()=>{
  await age();await page.locator('[data-admin-record]').filter({has:page.locator('.copy-reference code').filter({hasText:new RegExp('^'+person.publicId+'$')})}).getByRole('button',{name:'Отозвать доступ',exact:true}).click();await confirm();await expect(page.locator('[data-admin-record]').filter({has:page.locator('.copy-reference code').filter({hasText:new RegExp('^'+person.publicId+'$')})})).toContainText('Отозван');await nav('Безопасность');await page.getByRole('tab',{name:'Журнал',exact:true}).click();await page.getByRole('searchbox',{name:'Поиск в журнале безопасности',exact:true}).fill(person.id);await page.getByRole('button',{name:'Найти',exact:true}).click();await expect(page.locator('[data-admin-record]').filter({hasText:'Отозван административный доступ'}).filter({hasText:person.id})).toBeVisible();await noOverflow()
 })
 await check('mandatory alert rules retain their protection and save bounded thresholds after confirmation',async()=>{
  await age();await nav('Оповещения');await page.getByRole('tab',{name:'Правила',exact:true}).click();const card=page.locator('.admin-management-rule').filter({hasText:'Повторные отказы административного входа'});await card.getByRole('button',{name:'Настроить правило',exact:true}).click();const editor=page.getByRole('dialog',{name:'Повторные отказы административного входа',exact:true});await expect(editor.getByRole('checkbox')).toBeDisabled();const next=String(Number(await editor.getByRole('spinbutton').inputValue())+1);await editor.getByRole('spinbutton').fill('0');await expect(editor.getByRole('button',{name:'Продолжить',exact:true})).toBeDisabled();await editor.getByRole('spinbutton').fill(next);await editor.getByRole('button',{name:'Продолжить',exact:true}).click();await confirm();await expect(card).toContainText(next+' отказ');await noOverflow()
 })
 await check('real backup creation and integrity verification return visible queue and catalogue results',async()=>{
  await age();await nav('Резервные копии');await page.getByRole('button',{name:'Создать резервную копию',exact:true}).click();await confirm();await expect(page.locator('[data-admin-record]').filter({hasText:'Ожидает обработчика'})).toBeVisible()
  const directory=await mkdtemp(path.join(os.tmpdir(),'staffly-management-ui-')),url=process.env.DATABASE_URL,options={managementUrl:url,backupUrl:url,directory,pgBin:process.env.PG_BIN}
  const {runBackupMaintenance}=await import('../../src/server/admin/management/backup-runner.ts')
  try{assert.equal((await runBackupMaintenance(options)).status,'succeeded');await nav('Безопасность');await nav('Резервные копии');await expect(page.getByRole('button',{name:'Проверить целостность',exact:true})).toBeEnabled();if(page.viewportSize().width<=900){for(const button of await page.locator('.admin-backup-row-actions .admin-btn').all()){const box=await button.boundingBox();assert(box&&box.width>=180&&box.height<=72,'Backup actions must remain readable on a phone')}}await page.getByRole('button',{name:'Проверить целостность',exact:true}).click();assert.equal((await runBackupMaintenance(options)).status,'succeeded');await nav('Безопасность');await nav('Резервные копии');await expect(page.locator('[data-admin-record]').filter({hasText:'Проверка целостности'})).toContainText('Готово');await page.getByRole('button',{name:'План восстановления',exact:true}).click();await expect(page.getByRole('heading',{name:'План восстановления копии',exact:true})).toBeVisible();await expect(page.getByLabel('Диагностика для копирования',{exact:true})).toHaveValue(/db:restore:check/);await page.getByRole('button',{name:'Понятно',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await shot('management-backups-completed');await noOverflow()}finally{await databasePool.query('DELETE FROM staffly_admin.backup_jobs WHERE requested_by=$1',[userId]);await databasePool.query('DELETE FROM staffly_admin.backups WHERE file_key LIKE $1',["staffly-%"]);await rm(directory,{recursive:true,force:true})}
 })
 await check('alerts reflect actual API failures, support search and acknowledge without hiding the cause',async()=>{
  await databasePool.query("DELETE FROM platform_request_errors WHERE source='request' AND status>=500");await databasePool.query('UPDATE staffly_admin.management_state SET alerts_checked_at=NULL WHERE id=1');await databasePool.query('SELECT public.platform_reconcile_admin_alerts()')
  for(let i=0;i<5;i++)await databasePool.query("INSERT INTO platform_request_errors(id,node_id,method,route,status,name,source) VALUES($1,$2,'POST','/api/probe',500,'Error','request')",[randomUUID(),randomUUID()])
  await databasePool.query('UPDATE staffly_admin.management_state SET alerts_checked_at=NULL WHERE id=1');await databasePool.query('SELECT public.platform_reconcile_admin_alerts()');await nav('Оповещения');await page.getByRole('tab',{name:'Активные',exact:true}).click();await page.getByRole('searchbox',{name:'Поиск оповещений',exact:true}).fill('серверные');await page.getByRole('button',{name:'Найти',exact:true}).click();const incident=page.locator('.admin-management-alert').filter({hasText:'Участились серверные ошибки'});await expect(incident).toBeVisible();await incident.getByRole('button',{name:'Принять к рассмотрению',exact:true}).click();await expect(incident).toContainText('Принято');await expect(incident.getByRole('button',{name:'Принять к рассмотрению',exact:true})).toHaveCount(0);await shot('management-alerts-active');await noOverflow()
 })
}
