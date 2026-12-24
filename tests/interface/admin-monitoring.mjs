import assert from 'node:assert/strict'
import { createServer as httpServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { spawn } from 'node:child_process'
import { waitForCompletedRequest } from './admin-requests.mjs'
import { resolveAdminSuite } from './admin-suites.mjs'

// The actual admin router and authentication run against the runner's temporary
// database. A test-only injected mail delivery captures synthetic codes in memory.
// There is no test code endpoint, auth bypass, working .env or external SMTP.
export async function runAdminInterface({prisma,env,root,temporary,output,options}){
 const suite=resolveAdminSuite(options)
 // Keep both sockets bound. Probing then releasing a port let Express
 // claim the same port before Vite started on Linux.
 const api=httpServer()
 const firefoxHome=path.join(temporary,'admin-firefox')
 let vite, closeDatabase
 try {
 await new Promise((resolve,reject)=>{api.once('error',reject);api.listen(0,'127.0.0.1',resolve)})
 const apiPort=api.address().port
 const {devApiProxy}=await import('../../scripts/dev-api-proxy.ts')
 vite=await createServer({configFile:false,root,cacheDir:path.join(temporary,'vite-cache'),plugins:[react(),devApiProxy(apiPort)],server:{host:'127.0.0.1',port:0,strictPort:true,watch:{ignored:['**/artifacts/**','**/storage/**','**/docs/**','**/src/server/**','**/src/generated/**']}},logLevel:'error'})
 await vite.listen()
 const port=vite.httpServer.address().port
 const origin=`http://127.0.0.1:${port}`;env.APP_ORIGIN=origin;process.env.APP_ORIGIN=origin
 const [{default:express},{default:cookieParser},{default:authRouter,requireAuth},{createAdminRouter},{default:profileRouter},{ApiError},{ZodError},{passwordHash},{databasePool},{createBusinessOrganization},{collectMonitoringSample,recordFeature,recordOrganizationPresence},{closeAdminDatabase}]=await Promise.all([
  import('express'),import('cookie-parser'),import('../../src/server/auth.ts'),import('../../src/server/admin/routes.ts'),import('../../src/server/profile/routes.ts'),import('../../src/server/api-error.ts'),import('zod'),import('../../src/server/auth/passwords.ts'),import('../../src/server/db.ts'),import('../support/business-organization.ts'),import('../../src/server/admin/collection.ts'),import('../../src/server/admin/database.ts'),
 ])
 closeDatabase=closeAdminDatabase
 const codes=new Map(),password='StafflyAdminUi-93!',pin='628491',hash=await passwordHash(password)
 const {default:organizationRouter}=await import('../../src/server/organizations/routes.ts')
 const {default:storageRouter}=await import('../../src/server/storage/routes.ts')
 const {replaceUserAvatar}=await import('../../src/server/storage/image-service.ts')
 const {supportResponses}=await import('../../src/server/support/diagnostics.ts')
 const {securityContext}=await import('../../src/server/security/journal.ts')
 const {createSupportRouter}=await import('../../src/server/support/routes.ts')
 const {publicContentRouter}=await import('../../src/server/public-content.ts')
 const organizationReadFailures = new Set()
 const app = express()
 app.use(securityContext)
 app.use(supportResponses)
 app.use(express.json())
 app.use('/api/public', publicContentRouter)
 app.use('/api/support', createSupportRouter())
 app.use('/api/organizations/:organizationId', (request, response, next) => {
   response.locals.operationsOrganizationId = request.params.organizationId
   next()
 })
 app.use(cookieParser())
 app.use('/api/auth', authRouter)
 app.use('/api/admin', createAdminRouter({
   sendCode: async (email, code) => { codes.set(email, code) },
   sendNotice: async () => {},
   sendManagementCode: async (email, code) => { codes.set(email, code) },
 }))
 app.use('/api', profileRouter)
 // Fault injection exists only in this isolated Express harness. The real
 // authentication, error handler, public response and diagnostic store run.
 app.get('/api/organizations/:organizationId', requireAuth, (request, _response, next) => {
   if (organizationReadFailures.has(request.params.organizationId)) {
     next(new Error('Synthetic organization read failure: private-operations-ui-marker'))
   } else next()
 })
 app.use('/api', organizationRouter)
 app.use('/api', storageRouter)
 app.use((error,_q,response,_next)=>{response.locals.supportError=error;response.status(error instanceof ApiError?error.status:error instanceof ZodError?400:500).json({code:error instanceof ApiError?error.code:'INTERNAL_ERROR',message:error instanceof ApiError?error.message:'Не удалось выполнить действие.'})})
 api.on('request',app)
 process.env.PLAYWRIGHT_BROWSERS_PATH??=path.join(root,'artifacts/browser-binaries')
 const {chromium,firefox,webkit,expect}=await import('playwright/test')
 await mkdir(firefoxHome,{recursive:true})
 const launch={chrome:()=>chromium.launch({headless:true,executablePath:process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':undefined}),firefox:async()=>{const home=path.join(firefoxHome,randomUUID());await mkdir(home,{recursive:true});return firefox.launch({headless:true,env:{...process.env,CFFIXED_USER_HOME:home}})},webkit:()=>webkit.launch({headless:true})}
 const result={suite,checks:[],errors:[],browserDiagnostics:[],screenshots:[]}
 const recordBrowserError=(error,details)=>{const native=error.message.includes('/api/support/client-errors')&&error.message.includes('due to access control checks');(native?result.browserDiagnostics:result.errors).push({...details,message:error.message,stack:error.stack})}
  for(const name of(options.browsers??'chrome').split(',')){
    for(const viewport of(options.viewports??'desktop,mobile').split(',')){
   const browser=await launch[name]()
   try{
     let activePin=pin,activeCheck=''
     const tag=`${name}-${viewport}`,email=`admin-ui-${randomUUID()}@example.test`,user=await prisma.user.create({data:{email,passwordHash:hash,emailVerifiedAt:new Date(),firstName:'Алексей',lastName:'Власов'}})
     await replaceUserAvatar(user.id,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'))
     await databasePool.query('INSERT INTO staffly_admin.accounts(user_id,privacy_operator) VALUES($1,$2)',[user.id,suite==='privacy'])
     const org=await createBusinessOrganization(user.id,{name:`Северная пекарня ${tag}`,description:null,timezone:'Europe/Moscow'})
     if(suite==='monitoring'){await prisma.organization.update({where:{id:org.id},data:{industry:'Синтетическая сфера',description:'Описание профиля для приёмки',contactEmail:'profile@example.test',website:'https://example.test'}});await prisma.organizationLocation.update({where:{id:org.locationId},data:{description:'Инструкция точки для приёмки'}});const {updateMemberPersonnel}=await import('../../src/server/organizations/member-personnel-service.ts'),{personnelBody}=await import('../../src/shared/member-personnel.ts');const member=await prisma.organizationMember.findUniqueOrThrow({where:{organizationId_userId:{organizationId:org.id,userId:user.id}}});await updateMemberPersonnel(user.id,org.id,member.id,personnelBody.parse({mode:'personnel',revision:1,personnelFirstName:'Иван',personnelLastName:'Кадровый',personnelMiddleName:'',personnelNumber:'ADM-01',workEmail:'admin-work@example.test',workPhone:''}))}
     const secondOrg=await createBusinessOrganization(user.id,{name:`Линия кофе ${tag}`,description:null,timezone:'Europe/Moscow'})
     if (suite === 'monitoring') {
       const { recordBusinessAction } = await import('../../src/server/admin/business-actions.ts')
       await recordFeature(org.id, 'availability')
       await prisma.$transaction(db => recordBusinessAction(db, org.id, 'shift-replacement'))
     }
     const themePreference = { name: 'staffly.theme', value: options.theme ?? 'light' }
     const context = await browser.newContext({
      viewport: viewport === 'mobile' ? { width: 320, height: 568 } : { width: 1600, height: 1100 },
      locale: 'ru-RU',
      reducedMotion: 'reduce',
      storageState: {
       cookies: [],
       origins: [{
        origin,
        localStorage: [themePreference, { name: 'staffly-cookie-consent', value: 'necessary' }],
       }],
      },
     })
     const login=await context.request.post(origin+'/api/auth/login',{data:{email,password},headers:{Origin:origin}});assert.equal(login.status(),200);const loginData=await login.json()
     const session=await prisma.authSession.findFirstOrThrow({where:{userId:user.id,revokedAt:null}});await prisma.authSession.update({where:{id:session.id},data:{lastActiveAt:new Date()}});await recordOrganizationPresence(user.id,session.id,org.id);await collectMonitoringSample()
     for(let day=1;day<=6;day++){await databasePool.query("INSERT INTO platform_activity_days(organization_id,user_id,day) VALUES($1,$2,(now() AT TIME ZONE 'Europe/Moscow')::date-$3::int) ON CONFLICT DO NOTHING",[org.id,user.id,day]);if(day%2===0)await databasePool.query("INSERT INTO platform_activity_days(organization_id,user_id,day) VALUES($1,$2,(now() AT TIME ZONE 'Europe/Moscow')::date-$3::int) ON CONFLICT DO NOTHING",[secondOrg.id,user.id,day])}
     await databasePool.query("INSERT INTO platform_online_samples(bucket,users_count,organizations_count,sessions_count) SELECT date_trunc('hour',now())-i*interval '1 hour',i%3+1,i%2+1,i%3+1 FROM generate_series(1,8) i ON CONFLICT DO NOTHING")
     const {captureRequestFailure,publishOperationsSnapshot}=await import('../../src/server/admin/operations/telemetry.ts')
     const {startBackgroundTask}=await import('../../src/server/background-task.ts')
     const operationsErrorId=randomUUID(),operationsNodeId=randomUUID()
     captureRequestFailure(Object.assign(new Error('private-operations-ui-marker'),{code:'42P01'}),{method:'POST',route:{path:'/organizations/:organizationId/documents'},auth:{userId:user.id}},500,operationsErrorId,org.id)
     const stopTask=startBackgroundTask({name:'Report exports',intervalMs:60000,run:async()=>{}})
     const { createApiFailureRecorder } = await import('../../src/server/admin/operations/api-failure-history.ts')
     const minute = Math.floor(Date.now() / 60000) * 60000
     const apiFailures = createApiFailureRecorder(minute - 8 * 60000)
     apiFailures.record(minute - 1000)
     await new Promise(resolve=>setTimeout(resolve,0));await publishOperationsSnapshot({role:'api',ready:()=>true,nodeId:operationsNodeId,apiFailures,http:()=>({requests:142,errors:1,active:0,meanMs:18.4})});await stopTask()
     const operationsJob=await prisma.reportExport.create({data:{userId:user.id,organizationId:org.id,input:{private:'private-operations-ui-marker'},inputHash:randomUUID().replaceAll('-','').padEnd(64,'a'),status:'FAILED',attempts:1,errorCode:'EXPORT_FAILED',expiresAt:new Date(Date.now()+3600000)}})
     await prisma.emailDelivery.create({data:{userId:user.id,organizationId:org.id,sourceKey:randomUUID(),sourceKind:'MANDATORY',payload:{private:'private-operations-ui-marker'},recipientEmail:'private-operations-recipient@example.test',status:'FAILED',attempts:7,lastErrorCode:'EAUTH',lastErrorAt:new Date()}})
     for(const entry of[{status:'PENDING'},{status:'PENDING',availableAt:new Date(Date.now()+600000)},{status:'PENDING',availableAt:new Date(Date.now()+600000),attempts:2},{status:'PENDING',lockedUntil:new Date(Date.now()+600000),attempts:1},{status:'SENT',deliveredAt:new Date()},{status:'SKIPPED'}])await prisma.emailDelivery.create({data:{userId:user.id,organizationId:org.id,sourceKey:randomUUID(),sourceKind:'MANDATORY',...entry}})
     context.on('weberror', error => recordBrowserError(error.error(), { tag, check: activeCheck, url: error.page()?.url() }))
     let page = await context.newPage()
     let parentPage = page
     const shot=async(label,target=page,fullPage=true)=>{const file=`admin-${tag}-${label}.png`;await target.screenshot({path:path.join(output,file),fullPage});result.screenshots.push(file)}
     const saveProgress = () => writeFile(path.join(output, 'admin-interface.json'), JSON.stringify(result, null, 2))
     const check = async (label, run) => {
      await databasePool.query('UPDATE api_rate_limits SET hits=0')
      activeCheck = label
      result.current = { tag, label }
      await saveProgress()
      console.log(`[admin/${suite}/${tag}] ${label}`)
      try {
       await run()
       result.checks.push({ tag, label, status: 'passed' })
      } catch (error) {
       result.checks.push({ tag, label, status: 'failed', error: error.message })
       await saveProgress()
       if (!page.isClosed()) {
        await shot('failure').catch(error => console.warn(`Failure screenshot unavailable: ${error.message}`))
       }
       throw error
      }
      await saveProgress()
     }
     const nav=async(label)=>{const compact=await page.evaluate(()=>matchMedia('(max-width: 1050px), (max-height: 699px)').matches);await expect(page.locator('.admin-root')).toHaveClass(compact?/has-compact-navigation/:/^(?!.*has-compact-navigation)/);const toggle=page.getByRole('button',{name:'Открыть навигацию',exact:true});if(compact&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();const sidebar=page.locator('.admin-sidebar'),link=sidebar.locator('a').filter({hasText:new RegExp('^'+label+'$')});if(!await link.isVisible()){const group=await link.evaluate(node=>node.closest('nav').getAttribute('aria-label'));await sidebar.getByRole('tab',{name:group,exact:true}).click()}await sidebar.getByRole('link',{name:label,exact:true}).click();await expect(page.getByRole('dialog',{name:'Навигация администратора',exact:true})).not.toBeVisible()}

     const noOverflow=async()=>{const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].filter(el=>{const r=el.getBoundingClientRect();return r.width&&r.right>innerWidth+1}).slice(0,15).map(el=>({tag:el.tagName,cls:el.className,right:el.getBoundingClientRect().right,overflow:getComputedStyle(el).overflowX,text:el.textContent?.slice(0,60)}))}));assert(geometry.scroll<=geometry.width+1,'No horizontal document overflow: '+JSON.stringify(geometry))}
     try{
      await check('admin CSS preserves public login and registration backgrounds and controls',async()=>{
       const clean = await browser.newContext({
        viewport: page.viewportSize(),
        locale: 'ru-RU',
        storageState: { cookies: [], origins: [{ origin, localStorage: [themePreference] }] },
       })
       try {
        const publicPage = await clean.newPage()
        await publicPage.goto(origin + '/auth')
        await expect(publicPage.locator('.auth__panel')).toBeVisible()
        const background = () => publicPage.locator('.auth').evaluate(node => getComputedStyle(node).backgroundImage)
        const before = await background()
        assert(before.includes('gradient'))
        await publicPage.evaluate(async () => { await import('/src/features/admin/admin-page.tsx') })
        assert.equal(await background(), before)
        await publicPage.getByRole('button', { name: 'Регистрация', exact: true }).click()
        assert.equal(await background(), before)
        assert(await publicPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
        await publicPage.screenshot({ path: path.join(output, 'auth-isolation-' + tag + '.png'), fullPage: true })
       } finally {
        await clean.close()
       }
      })
      await check('signed-in homepage shows the shared avatar without an admin link', async () => {
       const publicReads = [
        ...['home', 'faq', 'contacts', 'announcement'].map(key => '/api/public/content/' + key),
        '/api/public/service-notice',
       ]
       await Promise.all([
        ...publicReads.map(route => waitForCompletedRequest(page, origin + route)),
        page.goto(origin + '/'),
       ])
       await expect(page.getByRole('button', { name: 'Открыть профиль', exact: true }).locator('.media-avatar')).toBeVisible()
       assert.equal(await page.getByRole('link', { name: 'Администрирование', exact: true }).count(), 0)
      })

      await check('organization picker opens a new admin tab with the shared avatar and PIN modal', async () => {
       await page.goto(origin + '/app')
       await expect(page.getByRole('heading', { name: 'Ваши организации', exact: true })).toBeVisible()
       const adminLink = page.getByRole('banner').getByRole('link', { name: 'Администрирование', exact: true })
       await expect(adminLink).toBeVisible()
       assert.equal(await page.locator('.organizations-page').getByRole('link', { name: 'Администрирование', exact: true }).count(), 0)
       await noOverflow()
       parentPage = page
       const popup = parentPage.waitForEvent('popup', { timeout: 30_000 })
       const popupAccess = waitForCompletedRequest(context, origin + '/api/admin/access', {
        matches: request => request.frame().page() !== parentPage,
       })
       const [opened, accessResponse] = await Promise.all([popup, popupAccess, adminLink.click()])
       page = opened
       assert.equal(accessResponse.request().frame().page(), opened)
       const access = await accessResponse.json()
       assert.equal(access.eligible, true)
       assert.equal(access.state, 'authenticate')
       await page.setViewportSize(viewport === 'mobile' ? { width: 320, height: 568 } : { width: 1600, height: 1100 })
       assert.equal(new URL(parentPage.url()).pathname, '/app')
       assert.equal(await page.evaluate(() => window.opener), null)
       await expect(page.getByRole('heading', { name: 'Подтвердите вход', exact: true })).toBeVisible()
       await expect(page.locator('.admin-auth-account .admin-avatar img')).toBeVisible();await shot('login');await page.getByLabel('Пароль аккаунта',{exact:true}).fill(password);await page.getByRole('button',{name:'Получить код на почту',exact:true}).click()
       await expect(page.getByRole('heading',{name:'Проверьте почту',exact:true})).toBeVisible()
       await page.reload()
       await expect(page.getByRole('heading',{name:'Проверьте почту',exact:true})).toBeVisible()
       await expect(page.getByRole('button',{name:'Запросить новый код',exact:true})).toBeDisabled()
       await expect(page.locator('.admin-auth-card').getByRole('status')).toContainText('Новый код можно запросить через')
       const { rows: [emailChallenge] } = await databasePool.query('SELECT count(*)::int AS count FROM staffly_admin.challenges WHERE user_id = $1 AND sent_at IS NOT NULL', [user.id])
       assert.equal(emailChallenge.count, 1)
       if (suite === 'monitoring' && name === 'chrome' && viewport === 'desktop') {
        await databasePool.query("UPDATE staffly_admin.challenges SET created_at = now() - interval '31 days', expires_at = now() - interval '1 second' WHERE user_id = $1", [user.id])
        await page.evaluate(() => {
         const now = Date.now
         Date.now = () => now() + 31 * 86400_000
         try { window.dispatchEvent(new Event('pageshow')) } finally { Date.now = now }
        })
        await expect(page.getByRole('heading', { name: 'Подтвердите вход', exact: true })).toBeVisible()
        await expect(page.locator('.admin-auth-card')).toContainText('Срок действия кода истёк')
        await expect(page.getByRole('button', { name: 'Подтвердить код', exact: true })).toHaveCount(0)
        await page.getByLabel('Пароль аккаунта', { exact: true }).fill(password)
        await page.getByRole('button', { name: 'Получить код на почту', exact: true }).click()
        await expect(page.getByRole('heading', { name: 'Проверьте почту', exact: true })).toBeVisible()
       }
       assert(codes.get(email))
       await page.getByLabel('Код из письма',{exact:false}).fill(codes.get(email))
       await page.getByRole('button',{name:'Подтвердить код',exact:true}).click()
       await expect(page.getByRole('heading',{name:'Создайте PIN-код',exact:true})).toBeVisible();await expect(page.getByRole('dialog',{name:'Создайте PIN-код',exact:true})).toBeVisible();assert(await page.getByRole('dialog',{name:'Создайте PIN-код',exact:true}).evaluate(node=>node.scrollHeight<=node.clientHeight+1),'First PIN setup fits without a scrollbar');assert.equal(await page.getByLabel('PIN-код из 6 цифр',{exact:false}).getAttribute('type'),'text');await expect(page.getByLabel('PIN-код из 6 цифр',{exact:false})).toBeFocused();await page.keyboard.type(pin);await page.getByRole('button',{name:'Продолжить',exact:true}).click();await expect(page.getByRole('textbox',{name:'Повторите PIN-код',exact:true})).toBeFocused();await page.keyboard.type(pin);await page.getByRole('button',{name:'Создать PIN и открыть панель',exact:true}).click();await expect(page.getByRole('heading',{name:'Обзор сервиса',exact:true})).toBeVisible()
       // The heading appears before overview data, which then mounts two more
       // readers. Wait for their rendered results before any suite can navigate.
       await expect(page.locator('.admin-overview-stat')).toHaveCount(4)
       await expect(page.locator('.admin-overview-check')).toHaveCount(4)
       await expect(page.locator('.admin-overview-loading')).toHaveCount(0)
       await expect(page.locator('.admin-overview [role="alert"]')).toHaveCount(0)
       await noOverflow();await shot('overview')
      })
      if (suite === 'privacy') {
        await check('privacy queue: pagination, account, long text and operator decision', async () => {
          const marker = randomUUID()
          const comment = marker + 'я'.repeat(700)
          await prisma.privacyRequest.createMany({data: Array.from({length: 25}, () => ({
            userId: user.id, kind: 'ACCESS', submissionKey: randomUUID(),
          }))})
          const current = await prisma.privacyRequest.create({data: {
            userId: user.id, kind: 'RECTIFY', submissionKey: randomUUID(), comment,
          }})
          await page.goto(origin + '/admin/management/privacy')
          const queue = page.locator('.admin-privacy__requests')
          const row = queue.locator('li').filter({ hasText: marker })
          await expect(queue.locator('li')).toHaveCount(25)
          await expect(row).toContainText(user.id)
          await noOverflow()
          const button = label => page.locator('.admin-privacy').getByRole('button', {name: label, exact: true})
          await button('Далее').click()
          await expect(row).toHaveCount(0)
          await button('Назад').click()
          await row.getByRole('button', {name:'Рассмотреть'}).click()
          await row.getByRole('textbox').fill('Обращение принято в работу')
          await noOverflow()
          await row.getByRole('button', {name:/Сохранить/}).click()
          await expect(row).toContainText('Ответ: Обращение принято в работу')
          const saved = await prisma.privacyRequest.findUniqueOrThrow({where:{id:current.id}})
          assert.equal(saved.status,'IN_REVIEW')
          assert.equal(saved.result,'Обращение принято в работу')
        })
        continue
      }
      if(suite==='overview'||suite==='monitoring'){const {checkOverview}=await import('./admin-overview.mjs');await checkOverview({page,check,expect,noOverflow,output,tag,prisma});if(suite==='overview')continue}
      if(suite==='console'){const {checkConsole}=await import('./admin-console.mjs');await checkConsole({page,check,expect,output,tag,noOverflow,databasePool,operationsErrorId});continue}
      if(suite==='media'){const {checkAdminMedia}=await import('./admin-media.mjs');await checkAdminMedia({page,nav,check,expect,prisma,hash,output,tag,noOverflow});continue}
      if(suite==='charts'||suite==='monitoring'){const {checkChartUi}=await import('./admin-chart-ui.mjs');await checkChartUi({page,nav,check,expect,noOverflow,output,tag,user});if(suite==='charts')continue}
      if(suite==='layout'){
       await check('monitoring and operations pages adapt across desktop, tablet and phone sizes',async()=>{
        const {checkAdminLayout}=await import('./admin-layout.mjs');await checkAdminLayout({page,nav,expect,org,userId:user.id,output,result,browser:name,operationsJobId:operationsJob.id,operationsErrorId})
       })
       continue
      }
      if(suite==='service'){const {checkService}=await import('./admin-service.mjs');await checkService({page,check,expect,prisma,databasePool,user,org,hash,password,codes,email,noOverflow,shot});continue}
      if(suite==='polish'){const {checkPolish}=await import('./admin-polish.mjs');await checkPolish({page,nav,check,expect,prisma,databasePool,user,org,hash,operationsJob,operationsErrorId,shot,noOverflow,output,tag,password,codes,email});continue}
      if(suite==='workflow'){const {checkWorkflow}=await import('./admin-workflow.mjs');await checkWorkflow({page,nav,check,expect,prisma,databasePool,user,org,hash,operationsJob,operationsErrorId,shot,noOverflow});continue}
      if(suite==='review-fixes'){const {checkReviewFixes}=await import('./admin-review-fixes.mjs');await checkReviewFixes({page,nav,check,expect,prisma,databasePool,password,hash,codes,email,user,org,shot,noOverflow});continue}
      if(suite==='management'){const {checkManagement}=await import('./admin-management.mjs');await checkManagement({page,nav,expect,check,shot,noOverflow,prisma,databasePool,password,hash,codes,email,userId:user.id,publicId:user.publicId,parentPage,origin,org});continue}
      if(suite==='operations'){
       const {checkOperations}=await import('./admin-operations.mjs');await checkOperations({page,nav,check,expect,org,user,pin:activePin,context,databasePool,prisma,output,result,tag,operationsJob,operationsErrorId,noOverflow,parentPage,loginData,publishOperationsSnapshot,operationsNodeId,organizationReadFailures})
       continue
      }
      await check('organizations search, filters, detail and resource tabs',async()=>{
       await nav('Организации');await expect(page.getByRole('heading',{name:'Организации',exact:true})).toBeVisible();await page.getByRole('searchbox',{name:'Поиск организаций',exact:true}).fill(org.name);await page.getByRole('button',{name:'Найти',exact:true}).click();await expect(page.locator('[data-admin-record]')).toHaveCount(1);await noOverflow();await shot('organizations');await page.locator('[data-admin-record]').getByRole('link',{name:'Подробнее',exact:true}).click();await expect(page.getByRole('heading',{name:org.name,exact:true})).toBeVisible();if(suite==='monitoring'){await expect(page.locator('.admin-main')).toContainText('Синтетическая сфера');await expect(page.locator('.admin-main')).toContainText('profile@example.test');await page.getByRole('button',{name:'Основная точка',exact:false}).click();await expect(page.locator('.admin-point-profiles')).toContainText('Инструкция точки для приёмки')}await noOverflow();await shot('organization-detail');if(suite==='monitoring'){await page.getByRole('button',{name:'Сотрудники',exact:true}).click();await expect(page.getByRole('heading',{name:'Кадровые карточки',exact:true})).toBeVisible();await expect(page.locator('.admin-personnel-card')).toContainText('ADM-01');await page.locator('.admin-personnel-card .employment-periods__toggle').click();await expect(page.locator('.admin-personnel-card .employment-periods__list')).toBeVisible();await page.getByRole('button',{name:'История кадровых изменений',exact:true}).click();await expect(page.locator('.admin-personnel-history')).toContainText('Кадровый');await noOverflow();await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await shot('personnel')}await page.getByRole('button',{name:'Использование ресурсов',exact:true}).click();await expect(page.getByRole('heading',{name:'Ресурсы организации',exact:true})).toBeVisible();if(suite==='monitoring')await expect(page.locator('.admin-feature-list').getByRole('listitem').filter({hasText:'Доступность и подбор замен'}).locator('strong')).toHaveText('1');await page.getByRole('button',{name:'Подписка',exact:true}).click();await expect(page.getByRole('heading',{name:'Текущая подписка',exact:true})).toBeVisible()
      })
      await check('masked users and read-only user detail',async()=>{
       await nav('Пользователи');await expect(page.getByRole('heading',{name:'Пользователи',exact:true})).toBeVisible();await page.getByRole('searchbox',{name:'Поиск пользователей',exact:true}).fill(email);await page.getByRole('button',{name:'Найти',exact:true}).click();await expect(page.locator('[data-admin-record]')).toHaveCount(1);await page.locator('[data-admin-record]').getByRole('link',{name:'Профиль и организации',exact:true}).click();await expect(page.getByRole('heading',{name:'Профиль пользователя',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:/Карточки организаций/})).toBeVisible();await expect(page.locator('.admin-member-link')).toHaveCount(2);
       if(suite==='monitoring'){
        const membership=page.locator('.admin-membership').filter({hasText:'ADM-01'})
        const toggle=membership.getByRole('button',{name:'Кадровая карточка',exact:true})
        await expect(toggle).toHaveAttribute('aria-expanded','false')
        await toggle.click()
        await expect(membership.locator('.admin-personnel-card')).toBeVisible()
        await expect(membership.locator('.admin-personnel-card')).toContainText('admin-work@example.test')
        await toggle.click()
        await expect(toggle).toHaveAttribute('aria-expanded','false')
       }
       await noOverflow();await shot('users')
      })
      await check('global events and organization history have readable labels, search and filters',async()=>{
       await nav('События');await expect(page.getByRole('heading',{name:'События сервиса',exact:true})).toBeVisible();await page.getByRole('searchbox',{name:'Поиск событий',exact:true}).fill('Создание');await page.getByRole('button',{name:'Найти события',exact:true}).click();await expect(page.locator('[data-admin-record]').first()).toContainText(/создание/i);await page.getByRole('combobox',{name:'Раздел',exact:true}).click();await page.getByRole('option',{name:'Организация',exact:true}).click();await expect(page.locator('[data-admin-record]').first()).toContainText('Организация');await noOverflow();await shot('events')
       const journal = new URL(page.url())
       journal.searchParams.set('eventFrom', '2026-12-23')
       journal.searchParams.set('eventTo', '2026-12-22')
       await page.goto(journal.href)
       await expect(page.getByRole('alert')).toContainText('Конечная дата должна быть не раньше начальной')
       await expect(page.getByRole('button', { name: 'Найти события' })).toBeDisabled()
       await expect(page.getByText(/По этим условиям событий не найдено/)).toHaveCount(0)
       await expect(page.getByRole('button', { name: /С даты: 23 декабря 2026 г/ })).toBeVisible()
       journal.searchParams.set('eventTo', '2026-12-23')
       await page.goto(journal.href)
       await expect(page.getByRole('button', { name: 'Найти события' })).toBeEnabled()
       await expect(page.getByRole('alert').filter({ hasText: 'Конечная дата' })).toHaveCount(0)
      })
      await check('online and analytics show real observations and collection date',async()=>{
       await nav('Онлайн');await expect(page.getByRole('heading',{name:'Онлайн',exact:true})).toBeVisible();await expect(page.locator('.admin-main')).toContainText(org.name);await noOverflow();await shot('online');await nav('Аналитика');await expect(page.getByRole('heading',{name:'Аналитика продукта',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Как читать график',exact:true}).last()).toBeVisible();
       if (suite === 'monitoring') {
        const availability = page.locator('.admin-feature-list').getByRole('listitem').filter({ hasText: 'Доступность и подбор замен' })
        await expect(availability.locator('strong')).toHaveText(/^[1-9]\d*$/)
        const replacements = page.locator('.admin-business-metrics').getByRole('listitem').filter({ hasText: 'Назначение замен по доступности' })
        await expect(replacements).toContainText(/[1-9]\d* замен/)
        await expect(replacements.locator('time')).toHaveAttribute('datetime', /^20\d\d-/)
       }
       await noOverflow();await shot('analytics');const marker=await page.locator('.admin-main').evaluate(node=>{node.dataset.stable='yes';return true});assert(marker);await page.getByRole('button',{name:'Всё время',exact:true}).click();await expect(page.getByRole('heading',{name:'Накопленные создания',exact:true})).toBeVisible();assert.equal(await page.locator('.admin-main').getAttribute('data-stable'),'yes');assert.equal(await page.locator('.admin-loading').count(),0);const chart=page.getByRole('slider').first();await chart.focus();await page.keyboard.press('ArrowLeft');await expect(page.locator('.admin-chart-tooltip').first()).toBeVisible()
      })
      await check('lock removes sensitive DOM, traps keyboard and rejects direct API access',async()=>{
       if(viewport==='mobile'&&await page.getByRole('button',{name:'Открыть навигацию',exact:true}).getAttribute('aria-expanded')!=='true')await page.getByRole('button',{name:'Открыть навигацию',exact:true}).click();await page.getByRole('button',{name:'Заблокировать панель',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Панель заблокирована',exact:true});await expect(dialog).toBeVisible();await expect(page.locator('.admin-main')).not.toContainText('Возвращаемость организаций');await expect(page.getByLabel('PIN-код',{exact:true})).toBeFocused();await page.keyboard.press('Tab');assert(await dialog.evaluate(node=>node.contains(document.activeElement)));await page.keyboard.press('Escape');await expect(dialog).toBeVisible();await noOverflow();assert(await dialog.evaluate(node=>node.scrollHeight<=node.clientHeight+1),'PIN dialog fits without internal scroll');const field=page.getByRole('textbox',{name:'PIN-код',exact:true});await page.keyboard.press('Shift+Tab');await expect(field).toBeFocused();await expect(page.getByRole('button',{name:'Разблокировать',exact:true})).toHaveCount(0)
       let unlockRequests=0
       await page.route('**/api/admin/unlock',async route=>{unlockRequests++;await new Promise(resolve=>setTimeout(resolve,200));await route.continue()})
       try{
        await page.keyboard.type('11122');assert.equal(unlockRequests,0,'An incomplete PIN does not consume an attempt');await expect(field).toHaveValue('11122')
        await page.keyboard.type('2');await page.keyboard.press('Enter');await expect(dialog).toContainText('4 из 5');await expect(field).toHaveValue('');await expect(field).toBeEditable();await expect(field).toBeFocused();assert.equal(unlockRequests,1,'Sixth digit and Enter send only one verification');await shot('locked')
        await page.keyboard.type('7');await expect(field).toHaveValue('7');await expect(field).toHaveAttribute('aria-invalid','false');assert.equal(unlockRequests,1,'Typing again after an error does not send an incomplete PIN')
       }finally{await page.unroute('**/api/admin/unlock')}
       const response=await context.request.get(origin+'/api/admin/monitoring/overview',{headers:{Authorization:'Bearer '+loginData.accessToken}});assert.equal(response.status(),423)
       const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));for(const value of[password,pin,codes.get(email)])assert(!storage.includes(value),'Secrets are not written to browser storage')
       await page.evaluate(()=>document.querySelector('.admin-lock-backdrop').remove());const bypass=await context.request.get(origin+'/api/admin/monitoring/overview',{headers:{Authorization:'Bearer '+loginData.accessToken}});assert.equal(bypass.status(),423);await page.reload();await expect(page.getByRole('dialog',{name:'Панель заблокирована',exact:true})).toBeVisible();await expect(page.getByLabel('PIN-код',{exact:true})).toBeFocused();await page.keyboard.type(activePin);await expect(page.getByRole('heading',{name:'Аналитика продукта',exact:true})).toBeVisible()
      })
      await check('server idle expiry survives refresh and UI removal',async()=>{
       await databasePool.query("UPDATE staffly_admin.sessions SET activity_at=now()-interval '6 minutes' WHERE user_id=$1 AND revoked_at IS NULL",[user.id]);await page.reload();await expect(page.getByRole('dialog',{name:'Панель заблокирована',exact:true})).toBeVisible();await expect(page.getByLabel('PIN-код',{exact:true})).toBeFocused();await page.keyboard.type(activePin);await expect(page.getByRole('heading',{name:'Аналитика продукта',exact:true})).toBeVisible()
      })
      await check('PIN recovery confirms password and email and requires a new elevated login',async()=>{
       if(viewport==='mobile')await page.getByRole('button',{name:'Открыть навигацию',exact:true}).click()
       await page.getByRole('button',{name:'Заблокировать панель',exact:true}).click();await page.getByRole('button',{name:'Забыли PIN-код?',exact:true}).click()
       await expect(page.getByRole('dialog',{name:'Сброс PIN-кода',exact:true})).toBeVisible()
       await databasePool.query("UPDATE staffly_admin.challenges SET created_at=now()-interval '2 minutes' WHERE user_id=$1",[user.id])
       await page.getByLabel('Пароль аккаунта',{exact:true}).fill(password);await page.getByRole('button',{name:'Получить код на почту',exact:true}).click()
       await expect(page.getByLabel('Код из письма',{exact:false})).toBeVisible();await page.getByLabel('Код из письма',{exact:false}).fill(codes.get(email))
       const nextPin='739482';await page.getByRole('button',{name:'Продолжить',exact:true}).click();await page.getByRole('textbox',{name:'Новый PIN-код',exact:true}).fill(nextPin);await page.getByRole('button',{name:'Продолжить',exact:true}).click();await page.getByRole('textbox',{name:'Повторите PIN-код',exact:true}).fill(nextPin);await page.getByRole('button',{name:'Изменить PIN-код',exact:true}).click()
       await expect(page.getByRole('heading',{name:'Подтвердите вход',exact:true})).toBeVisible();await expect(page.locator('.admin-auth-card')).toContainText('PIN-код изменён')
       await databasePool.query("UPDATE staffly_admin.challenges SET created_at=now()-interval '2 minutes' WHERE user_id=$1",[user.id])
       await page.getByLabel('Пароль аккаунта',{exact:true}).fill(password);await page.getByRole('button',{name:'Получить код на почту',exact:true}).click();await expect(page.getByLabel('Код из письма',{exact:false})).toBeVisible();await page.getByLabel('Код из письма',{exact:false}).fill(codes.get(email));await page.getByRole('button',{name:'Подтвердить код',exact:true}).click();await expect(page.getByRole('dialog',{name:'Панель заблокирована',exact:true})).toBeVisible();await expect(page.getByLabel('PIN-код',{exact:true})).toBeFocused();await page.keyboard.type(nextPin);await expect(page.getByRole('heading',{name:'Аналитика продукта',exact:true})).toBeVisible();activePin=nextPin
      })
      await check('error screens and browser back preserve navigation on a narrow viewport',async()=>{
       await nav('Организации');await expect(page.locator('[data-admin-record]').first()).toBeVisible();await databasePool.query('UPDATE organizations SET deleted_at=now() WHERE id=$1',[org.id]);await page.locator(`a.admin-btn[href="/admin/organizations/${org.id}"]`).click();await expect(page.getByRole('heading',{name:'Не удалось загрузить страницу',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Повторить загрузку',exact:true})).toBeVisible();await noOverflow();await shot('organization-error');await page.getByRole('button',{name:/^К /}).click();await expect(page.getByRole('heading',{name:'Организации',exact:true})).toBeVisible();await nav('Аналитика');await expect(page.getByRole('heading',{name:'Аналитика продукта',exact:true})).toBeVisible()
      })
      if(name==='chrome'&&viewport==='desktop')await check('20-second polling keeps the page mounted and does not extend the PIN idle timeout',async()=>{
       await new Promise(resolve=>setTimeout(resolve,1000));const before=(await databasePool.query('SELECT activity_at FROM staffly_admin.sessions WHERE user_id=$1 AND revoked_at IS NULL',[user.id])).rows[0].activity_at.toISOString();const response=await page.waitForResponse(response=>response.url().includes('/api/admin/monitoring/analytics')&&response.status()===200,{timeout:25000});assert(response.ok());const after=(await databasePool.query('SELECT activity_at FROM staffly_admin.sessions WHERE user_id=$1 AND revoked_at IS NULL',[user.id])).rows[0].activity_at.toISOString();assert.equal(after,before);assert.equal(await page.locator('.admin-loading').count(),0)
      })
      await check('administrative revocation closes an existing browser session',async()=>{
       await databasePool.query('UPDATE staffly_admin.accounts SET enabled=false,version=version+1 WHERE user_id=$1',[user.id]);await page.reload();await expect(page.getByRole('heading',{name:'Доступ не предоставлен',exact:true})).toBeVisible();assert.equal(await page.locator('.admin-topbar,.admin-sidebar,.admin-main').count(),0);await noOverflow()
      })
      await check('exit revokes elevation, closes the admin window and leaves organization selection open',async()=>{
       await databasePool.query('UPDATE staffly_admin.accounts SET enabled=true,version=version+1 WHERE user_id=$1',[user.id]);await databasePool.query("UPDATE staffly_admin.challenges SET created_at=now()-interval '2 minutes' WHERE user_id=$1",[user.id]);const headers={Origin:origin,Authorization:'Bearer '+loginData.accessToken};const challenge=await context.request.post(origin+'/api/admin/challenge',{headers,data:{password,purpose:'LOGIN'}});assert.equal(challenge.status(),200);const challengeData=await challenge.json();assert.equal((await context.request.post(origin+'/api/admin/verify',{headers,data:{challengeId:challengeData.challengeId,code:codes.get(email)}})).status(),200);assert.equal((await context.request.post(origin+'/api/admin/unlock',{headers,data:{pin:activePin}})).status(),200);await page.reload();await expect(page.getByRole('heading',{name:'Аналитика продукта',exact:true})).toBeVisible();if(viewport==='mobile'&&await page.getByRole('button',{name:'Открыть навигацию',exact:true}).getAttribute('aria-expanded')!=='true')await page.getByRole('button',{name:'Открыть навигацию',exact:true}).click();const closed=page.waitForEvent('close');await page.getByRole('button',{name:'Выйти из панели',exact:true}).click();await closed;assert(!parentPage.isClosed());assert.equal(new URL(parentPage.url()).pathname,'/app');const denied=await context.request.get(origin+'/api/admin/monitoring/overview',{headers});assert([403,429].includes(denied.status()),'A signed-out elevated session cannot read admin data');if(denied.status()===429)assert.equal((await denied.json()).code,'TOO_MANY_REQUESTS');const valid=(await databasePool.query('SELECT count(*)::int AS count FROM staffly_admin.sessions s JOIN staffly_admin.accounts a ON a.user_id=s.user_id AND a.version=s.grant_version WHERE s.user_id=$1 AND s.revoked_at IS NULL AND s.expires_at>now()',[user.id])).rows[0].count;assert.equal(valid,0,'Elevation was revoked even when the fast UI suite exhausted the real per-account rate budget');assert.equal((await context.request.get(origin+'/api/auth/me',{headers})).status(),200)
      })
     }finally{await prisma.platformRuntimeNode.updateMany({where:{id:operationsNodeId},data:{stoppedAt:new Date(),ready:false}});await context.close();await saveProgress()}
   }finally{await browser.close()}
    }
  }
  assert.equal(result.errors.length,0,JSON.stringify(result.errors));return result
 }finally{
  await vite?.close();await new Promise(resolve=>{api.close(resolve);api.closeAllConnections()});await closeDatabase?.()
  // macOS adds deny-delete ACLs to Firefox's synthetic Library directory.
  // Remove only ACLs inside this run's private temporary browser home.
  if(process.platform==='darwin')await new Promise(resolve=>{const child=spawn('/bin/chmod',['-R','-P','-N',firefoxHome],{stdio:'ignore'});child.once('error',resolve);child.once('exit',resolve)})
 }
}
