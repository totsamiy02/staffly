import { useRegistrationVersions } from './registration-versions.ts'
import AuthConsents, { AuthPrivacyLink, RegistrationPrivacyNotice, YandexPrivacyNotice } from './auth-consents.tsx'
import RequestErrorMessage from '../../component/ui/request-error-message.tsx'
import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { authGet, authPost, useAuth } from '../../app/auth/auth-context.tsx'
import { safeReturnTo } from '../../app/auth/return-to.ts'
import { yandexMessage } from '../../app/auth/yandex.ts'
import YandexButton from '../../component/ui/yandex-button.tsx'
import './auth.scss'

type Mode = 'login' | 'register'
type Field = 'email' | 'password'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function FieldIcon({ kind }: { kind: 'email' | 'password' }) {
  return kind === 'email' ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
    </svg>
  )
}

function EyeIcon({ visible }: { visible: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.5" />
      {!visible && <path d="m3 21 18-18" />}
    </svg>
  )
}

function AuthPage() {
  const navigate = useNavigate()
  const { login, user, loading } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const mode: Mode = searchParams.get('mode') === 'register' ? 'register' : 'login'
  const versions = useRegistrationVersions(mode === 'register')
  const [acceptedData, setAcceptedData] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState('')
  const consentData = Boolean(acceptedData && acceptedData === versions.data?.dataConsentVersion)
  const consentTerms = Boolean(acceptedTerms && acceptedTerms === versions.data?.termsVersion)
  const requestedReturnTo = searchParams.get('returnTo')
  const returnTo = safeReturnTo(requestedReturnTo)
  const yandex = useQuery({ queryKey: ['yandex-status'], queryFn: () => authGet<{ enabled: boolean }>('yandex/status'), staleTime: 60_000, retry: false })
  const [yandexBusy, setYandexBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState(() => yandexMessage(searchParams.get('yandex')))
  const [notice, setNotice] = useState('')
  const [visible, setVisible] = useState<Record<'password', boolean>>({ password: false })
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({})
  const [attempted, setAttempted] = useState(false)

  const emailError = !email.trim() ? 'Укажите электронную почту.' : !emailPattern.test(email.trim()) ? 'Введите корректный адрес почты.' : ''
  const passwordError = mode === 'login' && !password ? 'Укажите пароль.' : ''

  if (!loading && user) return <Navigate to={returnTo} replace />

  function switchMode(next: Mode) {
    setSearchParams({ mode: next, ...(requestedReturnTo ? { returnTo: requestedReturnTo } : {}) })
    setAttempted(false)
    setTouched({})
    setAcceptedData('')
    setAcceptedTerms('')
    setServerError('')
    setNotice('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAttempted(true)
    if (emailError || passwordError) { event.currentTarget.querySelector<HTMLInputElement>(`input[name="${emailError ? 'email' : 'password'}"]`)?.focus(); return }
    if (mode === 'register' && (!consentData || !consentTerms || !versions.data)) {
      event.currentTarget.querySelector<HTMLInputElement>('.auth__consents input:not(:checked)')?.focus()
      return
    }
    setSubmitting(true)
    setServerError('')
    setNotice('')
    try {
      if (mode === 'register') {
        await authPost('register', { email })
        navigate('/verify-email', { state: { email: email.trim().toLowerCase(), cooldownUntil: Date.now() + 60_000, returnTo, accepted: versions.data } })
      } else {
        await login(email, password)
        navigate(returnTo, { replace: true })
      }
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'Не удалось выполнить запрос.')
    } finally {
      setSubmitting(false)
    }
  }

  async function startYandex() {
    setYandexBusy(true); setServerError(''); setNotice('')
    try {
      const result = await authPost<{ authorizationUrl: string }>('yandex/start', { returnTo })
      window.location.assign(result.authorizationUrl)
    } catch (error) { setServerError(error instanceof Error ? error.message : 'Не удалось начать вход через Яндекс.'); setYandexBusy(false) }
  }

  async function resendVerification() {
    setSubmitting(true)
    try {
      const result = await authPost<{ message: string }>('resend-verification', { email })
      setNotice(result.message)
      setServerError('')
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'Не удалось выполнить запрос.')
    } finally {
      setSubmitting(false)
    }
  }

  function input(name: Field, placeholder: string, value: string, setValue: (value: string) => void, error: string) {
    const isPassword = name !== 'email'
    const showError = (attempted || touched[name]) && error
    return (
      <div className="auth__field-group">
        <div className={`auth__field${showError ? ' auth__field--invalid' : ''}`}>
          <FieldIcon kind={isPassword ? 'password' : 'email'} />
          <input
            aria-label={placeholder}
            aria-invalid={Boolean(showError)}
            aria-describedby={showError ? `${name}-error` : undefined}
            name={name}
            autoComplete={isPassword ? 'current-password' : mode === 'login' ? 'username' : 'email'}
            spellCheck={false}
            type={isPassword ? visible[name] ? 'text' : 'password' : 'email'}
            placeholder={placeholder}
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onBlur={() => setTouched((current) => ({ ...current, [name]: true }))}
          />
          {isPassword && (
            <button type="button" className="auth__eye" aria-label={visible[name] ? 'Скрыть пароль' : 'Показать пароль'} onClick={() => setVisible((current) => ({ ...current, [name]: !current[name] }))}>
              <EyeIcon visible={visible[name]} />
            </button>
          )}
        </div>
        {showError && <p className="auth__error" id={`${name}-error`}><RequestErrorMessage error={error} /></p>}
      </div>
    )
  }

  return (
    <main className="auth">
      <div className="auth__panel">
        <Link className="auth__back" to="/" aria-label="На главную"><span>На главную</span></Link>
        <a className="auth__brand" href="/">Staffly</a>


        <div className="auth__tabs" role="group" aria-label="Выберите действие">
          <button type="button" className={mode === 'login' ? 'auth__tab auth__tab--active' : 'auth__tab'} aria-pressed={mode === 'login'} onClick={() => switchMode('login')}>Вход</button>
          <button type="button" className={mode === 'register' ? 'auth__tab auth__tab--active' : 'auth__tab'} aria-pressed={mode === 'register'} onClick={() => switchMode('register')}>Регистрация</button>
        </div>

        <div className="auth__content">
          <h1>{mode === 'login' ? 'С возвращением!' : 'Создайте аккаунт'}</h1>
          <p className="auth__intro">{mode === 'login' ? 'Войдите в свой аккаунт, чтобы продолжить' : 'Сначала подтвердим почту, затем вы создадите пароль'}</p>

          {mode === 'login' && yandex.data?.enabled && <div className="auth__social">
            <YandexPrivacyNotice />
            <YandexButton disabled={submitting || loading} busy={yandexBusy} onClick={() => { void startYandex() }} />
            <div className="auth__divider"><span>или по электронной почте</span></div>
          </div>}

          <form noValidate onSubmit={submit}>
            <div className="auth__fields">
              {input('email', 'Электронная почта', email, setEmail, emailError)}
              {mode === 'login' && input('password', 'Пароль', password, setPassword, passwordError)}
            </div>

            {mode === 'register' && <>
              <RegistrationPrivacyNotice />
              <AuthConsents consentData={consentData} consentTerms={consentTerms} attempted={attempted}
                onData={checked => setAcceptedData(checked ? versions.data?.dataConsentVersion ?? '' : '')}
                onTerms={checked => setAcceptedTerms(checked ? versions.data?.termsVersion ?? '' : '')} />
              {versions.isError && <p className="auth__error" role="alert">Не удалось загрузить документы. <button className="auth__text-button" type="button" onClick={() => void versions.refetch()}>Повторить</button></p>}
            </>}

            {mode === 'login' && (
              <div className="auth__options">
                <button type="button" className="auth__forgot" onClick={() => navigate('/forgot-password', { state: { email, returnTo } })}>Забыли пароль?</button>
              </div>
            )}
            {mode === 'login' && !yandex.data?.enabled && <p className="auth__legal"><AuthPrivacyLink /></p>}

            {serverError && <p className="auth__error" role="alert"><RequestErrorMessage error={serverError} /></p>}
            {serverError.includes('Подтвердите email') && <><button className="auth__text-button" type="button" onClick={() => { void resendVerification() }} disabled={submitting}>Отправить код повторно</button><br /><Link className="auth__text-button" to="/verify-email" state={{ email: email.trim().toLowerCase(), returnTo }}>Ввести код</Link></>}
            {notice && <p className="auth__notice" role="status">{notice}</p>}
            <button className="auth__submit" type="submit" disabled={submitting || yandexBusy || mode === 'register' && !versions.data}>{submitting ? 'Подождите…' : mode === 'login' ? 'Войти' : 'Получить код'}</button>
          </form>
          {mode === 'register' && yandex.data?.enabled && <div className="auth__social auth__social--register">
            <div className="auth__divider"><span>или через Яндекс ID</span></div>
            <YandexPrivacyNotice />
            <YandexButton disabled={submitting || loading} busy={yandexBusy} onClick={() => { void startYandex() }} />
          </div>}
        </div>


      </div>
    </main>
  )
}

export default AuthPage
