import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../app/auth/auth-context.tsx'
import type { RequestFailure } from '../../app/auth/request-errors.ts'
import type { AdminEmailChallenge } from '../../shared/admin-email-challenge.ts'
import type { AdminAccess } from './contracts.ts'
import RequestErrorMessage from '../../component/ui/request-error-message.tsx'
import Avatar from '../../component/ui/avatar/avatar.tsx'
import { useDialogFocus } from '../../component/ui/modal/dialog-focus.ts'
import { useAdmin } from './admin-data.tsx'
import { AdminIcon } from './admin-elements.tsx'
import PinField from './pin-field.tsx'

export function AdminAuthForm({reset=false,onCancel}:{reset?:boolean;onCancel?:()=>void}){
 const { user } = useAuth()
 const { access, request, accept } = useAdmin()
 const purpose = reset ? 'RESET_PIN' : 'LOGIN'
 const existingChallenge = access.pendingChallenge?.purpose === purpose ? access.pendingChallenge : null
 const [challenge, setChallenge] = useState<AdminEmailChallenge | null>(existingChallenge)
 const [retryAt, setRetryAt] = useState(() => existingChallenge ? Date.parse(existingChallenge.retryAt) : 0)
 const [now, setNow] = useState(Date.now)
 const [password, setPassword] = useState('')
 const [code, setCode] = useState('')
 const [newPin, setNewPin] = useState('')
 const [pin, setPin] = useState('')
 const [stage, setStage] = useState<'code' | 'pin' | 'confirm'>('code')
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState<Error | null>(null)
 const [notice, setNotice] = useState(access.reset ? 'PIN-код изменён. Подтвердите административный вход заново.' : '')
 const pending = useRef(false)
 const expiresAt = challenge ? Date.parse(challenge.expiresAt) : 0
 const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000))

 const clearChallenge = useCallback(() => {
  setChallenge(null)
  setCode('')
  setPin('')
  setNewPin('')
  setStage('code')
  setError(null)
 }, [])
 const expireChallenge = useCallback(() => {
  clearChallenge()
  setRetryAt(0)
  setNotice('Срок действия кода истёк. Запросите новый код.')
 }, [clearChallenge])

 useEffect(() => {
  if (!expiresAt && !retryAt) return
  const updateClock = () => {
   const current = Date.now()
   setNow(current)
   if (expiresAt && current >= expiresAt) expireChallenge()
   if (current >= Math.max(expiresAt, retryAt)) window.clearInterval(timer)
  }
  const timer = window.setInterval(updateClock, 1000)
  document.addEventListener('visibilitychange', updateClock)
  window.addEventListener('pageshow', updateClock)
  return () => {
   window.clearInterval(timer)
   document.removeEventListener('visibilitychange', updateClock)
   window.removeEventListener('pageshow', updateClock)
  }
 }, [expiresAt, retryAt, expireChallenge])

 async function submit(event: FormEvent) {
  event.preventDefault()
  if (pending.current || !challenge && Date.now() < retryAt) return
  if (expiresAt && Date.now() >= expiresAt) {
   expireChallenge()
   return
  }
  pending.current = true
  setError(null)
  setBusy(true)
  try {
   if (!challenge) {
    // Let SMTP report its own connection failure before the browser times out.
    const sent = await request<AdminEmailChallenge>('/challenge', { method: 'POST', body: { password, purpose }, timeoutMs: 60_000 })
    setPassword('')
    setChallenge(sent)
    setNotice('')
    setNow(Date.now())
    setRetryAt(Date.parse(sent.retryAt))
   } else if (reset && stage === 'code') {
    setStage('pin')
   } else if (reset && stage === 'pin') {
    setNewPin(pin)
    setPin('')
    setStage('confirm')
   } else {
    if (reset && newPin !== pin) throw new Error('PIN-коды не совпадают. Повторите новый код.')
    const result = await request<AdminAccess>('/verify', {
     method: 'POST',
     body: { challengeId: challenge.challengeId, code, ...(reset ? { newPin, confirmPin: pin } : {}) },
    })
    clearChallenge()
    setRetryAt(0)
    accept(result)
    if (result.reset) setNotice('PIN-код изменён. Все административные сеансы завершены. Подтвердите вход заново.')
   }
  } catch (error) {
   const failure: RequestFailure = error instanceof Error ? error : new Error('Не удалось подтвердить вход.')
   if (failure.code === 'ADMIN_EMAIL_COOLDOWN') {
    const seconds = (failure.errors as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds
    const remainingMs = seconds !== undefined && Number.isInteger(seconds) && seconds > 0 && seconds <= 60
     ? seconds * 1000
     : failure.retryAfterMs ?? 60_000
    const current = Date.now()
    setNow(current)
    setRetryAt(current + remainingMs)
   } else {
    setError(failure)
   }
  } finally {
   pending.current = false
   setBusy(false)
  }
 }
 const pinStep=reset&&challenge&&stage!=='code'
 return <form className="admin-auth-card" onSubmit={event=>void submit(event)} autoComplete={pinStep?'off':undefined}>
  <div className="admin-auth-symbol"><AdminIcon name={reset?'key':'shield'}/></div>
  <div className="admin-eyebrow">Доступ администратора</div><h1 id="admin-auth-heading">{pinStep?stage==='confirm'?'Повторите новый PIN':'Новый PIN-код':reset?'Сброс PIN-кода':challenge?'Проверьте почту':'Подтвердите вход'}</h1>
  <p>{pinStep?'Код нужен для быстрой разблокировки панели. Не используйте дату рождения или простые последовательности.':reset?'Подтвердите пароль и почту. После смены PIN все административные сеансы завершатся.':challenge?'Введите 6 цифр из письма. Код действует 5 минут.':'Введите пароль аккаунта, затем подтвердите вход кодом из письма.'}</p>
  {!pinStep&&<div className="admin-auth-account"><Avatar url={user?.avatarUrl} name={user?.displayName??''} className="admin-avatar" eager/><div><strong>{user?.displayName}</strong><small>{user?.email}</small></div></div>}
  {notice&&<p className="admin-notice" role="status">{notice}</p>}
  {!challenge&&<label>Пароль аккаунта<input name="password" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/></label>}
  {challenge&&!pinStep&&<PinField label="Код из письма" value={code} onChange={setCode} masked={false} autoFocus/>}
  {pinStep&&<PinField key={stage} label={stage==='confirm'?'Повторите PIN-код':'Новый PIN-код'} value={pin} onChange={setPin} invalid={Boolean(error)} autoFocus/>}
  {error&&<div role="alert"><RequestErrorMessage error={error}/></div>}
  <button type="submit" className="admin-btn admin-btn--primary admin-full" disabled={busy || !challenge && remaining > 0}>{busy?challenge?'Проверяем…':'Отправляем код…':pinStep?stage==='confirm'?'Изменить PIN-код':'Продолжить':challenge?reset?'Продолжить':'Подтвердить код':'Получить код на почту'}</button>
  {challenge&&!pinStep&&<button className="admin-text-button" type="button" disabled={busy || remaining > 0} onClick={clearChallenge}>Запросить новый код</button>}
  {!pinStep && remaining > 0 && <p role="status">Новый код можно запросить через {remaining} с.</p>}
  {pinStep&&stage==='confirm'&&<button className="admin-text-button" type="button" onClick={()=>{setStage('pin');setPin('');setError(null)}}>Изменить новый PIN</button>}
  {onCancel?<button className="admin-text-button" type="button" onClick={onCancel}>Вернуться к разблокировке</button>:<a className="admin-text-link" href="/app">К выбору организации</a>}
 </form>
}
export function AdminLock({setup=false}:{setup?:boolean}){
 const {access,request,accept,leave}=useAdmin(),[pin,setPin]=useState(''),[firstPin,setFirstPin]=useState(''),[confirm,setConfirm]=useState(false),[error,setError]=useState<Error|null>(null),[busy,setBusy]=useState(false)
 const [reset, setReset] = useState(() => !setup && access.pendingChallenge?.purpose === 'RESET_PIN')
 const ref=useRef<HTMLDivElement>(null),pending=useRef(false);useDialogFocus(ref)
 // The dialog focus trap runs first; keep the PIN ready for typing afterwards.
 useLayoutEffect(()=>{if(!reset&&!busy)ref.current?.querySelector<HTMLInputElement>('input[name="staffly-unlock-code"]')?.focus({preventScroll:true})},[reset,busy,confirm])
 async function submit(value:string){
  if(pending.current||!/^\d{6}$/.test(value))return
  pending.current=true;setBusy(true);setError(null)
  try{
   if(setup&&!confirm){setFirstPin(value);setPin('');setConfirm(true);return}
   if(setup&&value!==firstPin)throw new Error('Коды не совпадают. Повторите выбранные 6 цифр.')
   accept(await request<AdminAccess>(setup?'/pin':'/unlock',{method:'POST',body:setup?{pin:firstPin,confirmPin:value}:{pin:value}}));setPin('');setFirstPin('')
  }catch(e){setPin('');setError(e instanceof Error?e:new Error('Не удалось подтвердить PIN.'));if(!setup)try{accept(await request<AdminAccess>('/access'))}catch{/* The main request handles authorization failures. */}}
  finally{pending.current=false;setBusy(false)}
 }
 function changePin(value:string){if(pending.current)return;setPin(value);setError(null);if(!setup&&value.length===6)void submit(value)}
 const heading=setup?confirm?'Повторите PIN-код':'Создайте PIN-код':'Панель заблокирована',remaining=access.attemptsRemaining??5
 return createPortal(<div className="admin-lock-backdrop"><div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={reset?'admin-auth-heading':'admin-lock-heading'} className="admin-lock-dialog">{reset?<AdminAuthForm reset onCancel={()=>setReset(false)}/>:<form onSubmit={e=>{e.preventDefault();void submit(pin)}} autoComplete="off" aria-busy={busy}>
  <div className="admin-lock-orbit"><div className="admin-auth-symbol"><AdminIcon name={setup?'shield':'lock'}/></div><span/><span/></div>
  <div className="admin-eyebrow">{setup?'Личное пространство администратора':'Безопасность Staffly'}</div><h2 id="admin-lock-heading">{heading}</h2>
  <p>{setup?confirm?'Повторите код, чтобы сохранить его.':'Вы уже в панели. Осталось создать 6-значный код для разблокировки после 5 минут бездействия.':'Введите 6 цифр личного PIN — панель откроется автоматически.'}</p>
  {setup&&<div className="admin-pin-progress" aria-label={`Шаг ${confirm?2:1} из 2`}><i className="is-complete"/><i className={confirm?'is-complete':''}/></div>}
  <div className={error?'admin-shake':''}><PinField label={setup?confirm?'Повторите PIN-код':'PIN-код из 6 цифр':'PIN-код'} value={pin} onChange={changePin} invalid={Boolean(error)} readOnly={busy} autoFocus/></div>
  {error&&<div role="alert"><RequestErrorMessage error={error}/></div>}
  {!setup&&<p className={`admin-attempts ${remaining<3?'is-warning':''}`} role="status">Осталось попыток: <strong>{remaining} из 5</strong>. После пяти ошибок потребуется пароль и письмо.</p>}
  {setup?<button className="admin-btn admin-btn--primary admin-full" disabled={busy}>{busy?'Проверяем…':confirm?'Создать PIN и открыть панель':'Продолжить'}</button>:<p className="admin-pin-checking" role="status">{busy?'Проверяем PIN…':''}</p>}
  {setup&&confirm?<button type="button" className="admin-text-button" disabled={busy} onClick={()=>{setConfirm(false);setPin('');setError(null)}}>Выбрать другой PIN</button>:!setup&&<button type="button" className="admin-text-button" disabled={busy} onClick={()=>{setPin('');setError(null);setReset(true)}}>Забыли PIN-код?</button>}
  <button type="button" className="admin-text-button admin-exit" disabled={busy} onClick={()=>void leave().catch(e=>setError(e))}>Выйти из панели</button>
 </form>}</div></div>,document.body)
}
