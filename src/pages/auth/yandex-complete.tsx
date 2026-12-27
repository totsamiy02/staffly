import Skeleton from '../../component/ui/skeleton.tsx'
import { useRegistrationVersions } from './registration-versions.ts'
import RequestErrorMessage from '../../component/ui/request-error-message.tsx'
import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { authGet, authPost, useAuth } from '../../app/auth/auth-context.tsx'
import type { YandexPending } from '../../app/auth/yandex.ts'
import { safeReturnTo } from '../../app/auth/return-to.ts'
import { YandexMark } from '../../component/ui/yandex-button.tsx'
import AuthConsents, { AuthPrivacyLink } from './auth-consents.tsx'
import './auth.scss'

export default function YandexCompletePage() {
  const navigate = useNavigate(), { completeYandex } = useAuth()
  const query = useQuery({ queryKey: ['yandex-pending'], queryFn: () => authGet<YandexPending>('yandex/pending'), retry: false, staleTime: Infinity })
  const [password, setPassword] = useState('')
  const [acceptedData, setAcceptedData] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState('')
  const [attempted, setAttempted] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const data = query.data
  const versions = useRegistrationVersions(data?.mode === 'register')
  const consentData = Boolean(acceptedData && acceptedData === versions.data?.dataConsentVersion)
  const consentTerms = Boolean(acceptedTerms && acceptedTerms === versions.data?.termsVersion)
  async function cancel() {
    setBusy(true)
    try { await authPost('yandex/cancel', {}); navigate(`/auth?returnTo=${encodeURIComponent(safeReturnTo(data?.returnTo))}`, { replace: true }) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось отменить вход.'); setBusy(false) }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setAttempted(true); setError('')
    if (!data || data.mode === 'register' && (!consentData || !consentTerms || !versions.data) || data.mode === 'connect' && !password) return
    setBusy(true)
    try {
      const result = await completeYandex(data.mode === 'register' ? { consentData, consentTerms, ...versions.data } : { currentPassword: password })
      navigate(safeReturnTo(result.returnTo), { replace: true })
    } catch (failure) {
      if ((failure as { code?: string }).code === 'LEGAL_VERSION_CHANGED') {
        setAcceptedData(''); setAcceptedTerms(''); void versions.refetch()
      }
      setError(failure instanceof Error ? failure.message : 'Не удалось завершить вход.')
      setBusy(false)
    }
  }
  return <main className="auth"><div className="auth__panel auth__panel--message auth__yandex-panel">
    <Link className="auth__brand" to="/">Staffly</Link>
    <div className="auth__provider-label"><YandexMark /><span>Вход через Яндекс</span></div>
    {query.isPending ? <Skeleton label="Проверяем данные аккаунта…" variant="text" /> : query.isError ? <><h1>Не удалось продолжить вход</h1><p role="alert"><RequestErrorMessage error={query.error} /></p><button className="auth__text-button" type="button" onClick={() => void query.refetch()}>Повторить</button><Link className="auth__text-button" to="/auth">Вернуться ко входу</Link></> : data && <>
      <h1>{data.mode === 'register' ? 'Завершите регистрацию' : 'Подключите Яндекс к аккаунту'}</h1>
      <div className="auth__yandex-identity"><strong>{[data.lastName, data.firstName].filter(Boolean).join(' ') || 'Аккаунт Яндекса'}</strong><span>{data.email}</span></div>
      <p>{data.mode === 'register' ? 'Создадим профиль Staffly с именем и аватаром из Яндекса. Пароль можно добавить позже в настройках.' : data.canConfirmPassword ? 'Аккаунт с этой почтой уже есть. Введите пароль Staffly, чтобы связать способы входа и сохранить ваши организации и данные.' : 'Аккаунт с этой почтой уже есть. Войдите привычным способом, подтвердите почту при необходимости и подключите Яндекс в настройках безопасности.'}</p>
      <p className="auth__legal"><AuthPrivacyLink /></p>
      <form onSubmit={submit}>
        {data.mode === 'connect' && <input type="email" name="username" autoComplete="username" value={data.email} readOnly hidden />}
        {data.mode === 'register' ? <AuthConsents consentData={consentData} consentTerms={consentTerms} onData={checked => setAcceptedData(checked ? versions.data?.dataConsentVersion ?? '' : '')} onTerms={checked => setAcceptedTerms(checked ? versions.data?.termsVersion ?? '' : '')} attempted={attempted} /> : data.canConfirmPassword ? <div className="auth__field"><input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" placeholder="Пароль Staffly" aria-label="Пароль Staffly" maxLength={256} required /></div> : null}
        {versions.isError && <p role="alert" className="auth__error">Документы недоступны. <button type="button" className="auth__text-button" onClick={() => void versions.refetch()}>Повторить</button></p>}
        {error && <p className="auth__error" role="alert"><RequestErrorMessage error={error} /></p>}
        {(data.mode === 'register' || data.canConfirmPassword) && <button className="auth__submit" disabled={busy || data.mode === 'register' && !versions.data}>{busy ? 'Подождите…' : data.mode === 'register' ? 'Создать аккаунт' : 'Подключить и войти'}</button>}
        {data.mode === 'connect' && <Link className="auth__text-button" to="/forgot-password" state={{ email: data.email, returnTo: data.returnTo }}>Не помню пароль</Link>}
      </form>
      <button className="auth__text-button" type="button" disabled={busy} onClick={() => { void cancel() }}>{data.mode === 'connect' && !data.canConfirmPassword ? 'Вернуться ко входу' : 'Отмена'}</button>
    </>}
  </div></main>
}
