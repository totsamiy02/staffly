import { useEffect, useState, type FormEvent } from 'react'
import { passwordValidationError } from '../../../app/auth/password-policy'
import { perform, codeOf, messageOf, type Identity, type Versions } from '../../../platform/android'
import yandex from '../../../assets/images/logo/yandex-mark.svg'
import { Brand, CodeField, Icon, LegalLink, PasswordField } from '../../components/controls'
import { AuthWave } from './AuthWave'
import { useBack } from '../../hooks/useBack'

const titles = {
  register: 'Регистрация',
  verify: 'Проверьте почту',
  login: 'С возвращением',
  forgot: 'Забыли пароль?',
  reset: 'Новый пароль',
  connect: 'Подтвердите аккаунт',
  provider: 'Вход через Яндекс',
}
type Step = keyof typeof titles | 'welcome'
type Props = { notice: string; onSuccess: (user: Identity) => void }

export default function Auth({ notice, onSuccess }: Props) {
  const [step, setStep] = useState<Step>('welcome')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [hint, setHint] = useState(notice)
  const [busy, setBusy] = useState(false)
  const [browser, setBrowser] = useState(false)
  const [until, setUntil] = useState(0)
  const [versions, setVersions] = useState<Versions>()
  const [accepted, setAccepted] = useState(false)
  const [terms, setTerms] = useState(false)
  const [retry, setRetry] = useState(0)
  const isStart = step === 'register' || step === 'login'
  const hasCode = step === 'verify' || step === 'reset'
  const creating = step === 'register' || step === 'provider' || step === 'verify'
  const needsConsent = creating && (step !== 'verify' || !accepted || !terms)

  useEffect(() => {
    if (!creating || versions) return
    let active = true
    perform('versions')
      .then((v) => {
        if (active) setVersions(v)
      })
      .catch((e) => {
        if (active) setError(messageOf(e))
      })
    return () => {
      active = false
    }
  }, [creating, versions, retry])

  function navigate(next: Step, message = '') {
    setStep(next)
    setError('')
    setHint(message)
    window.scrollTo(0, 0)
  }
  function back() {
    if (browser) {
      void perform('cancelYandex')
      return
    }
    if (busy) return
    if (step === 'provider' || step === 'connect') void perform('cancelYandex')
    if (step === 'verify') navigate('register')
    else if (step === 'reset') navigate('forgot')
    else if (step === 'forgot') navigate('login')
    else navigate('welcome')
  }
  useBack(browser || step !== 'welcome' ? back : undefined)

  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setHint('')
    try {
      await task()
    } catch (e) {
      if (codeOf(e) === '409' && creating) {
        setAccepted(false)
        setTerms(false)
        setVersions(undefined)
      }
      if (codeOf(e) !== 'CANCELLED') setError(messageOf(e))
    } finally {
      setBusy(false)
      setBrowser(false)
    }
  }

  async function requestCode(resend = false) {
    const recovery = step === 'forgot' || step === 'reset'
    const action = recovery ? 'forgot-password' : resend ? 'resend-verification' : 'register'
    const receipt = await perform(action, { email: email.trim() })
    setUntil(Date.now() + 60000)
    navigate(recovery ? 'reset' : 'verify', receipt.message.includes('SMTP') ? receipt.message : '')
  }

  async function startYandex() {
    setBrowser(true)
    const result = await perform('yandex')
    if ('user' in result) {
      onSuccess(result.user)
      return
    }
    setEmail(result.email)
    setAccepted(false)
    setTerms(false)
    setVersions(undefined)
    navigate(result.mode === 'connect' ? 'connect' : 'provider')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const address = email.trim()
    const password = String(data.get('password') ?? '')
    const confirmPassword = String(data.get('confirmPassword') ?? '')
    const code = String(data.get('code') ?? '')
    void run(async () => {
      if (creating && (!accepted || !terms || !versions)) throw new Error('Подтвердите оба согласия.')
      const consent = { ...versions!, consentData: true as const, consentTerms: true as const }
      if (step === 'register' || step === 'forgot') {
        await requestCode()
        return
      }
      if (step === 'provider' || step === 'connect') {
        const result = await perform(
          'completeYandex',
          step === 'connect' ? { currentPassword: password } : consent,
        )
        onSuccess(result.user)
        return
      }
      if (step === 'login') {
        onSuccess((await perform('login', { email: address, password })).user)
        return
      }
      const problem = passwordValidationError(password)
      if (problem) throw new Error(problem)
      if (password !== confirmPassword) throw new Error('Пароли не совпадают.')
      const fields = { email: address, code, password, confirmPassword }
      if (step === 'reset') {
        const result = await perform('reset-password', fields)
        navigate('login', result.message)
      } else onSuccess((await perform('verify-email', { ...fields, ...consent })).user)
    })
  }

  const legal = (
    <div className="bottom">
      <LegalLink name="privacy">Конфиденциальность</LegalLink>
      <LegalLink name="terms">Условия использования</LegalLink>
    </div>
  )
  if (step === 'welcome') {
    return (
      <main id="flow" className="entry welcome" key={step}>
        <AuthWave />
        <Brand />
        <div className="choices">
          {hint && <div role="status">{hint}</div>}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {browser ? (
            <button className="ya" onClick={back}>
              Отменить вход через Яндекс
            </button>
          ) : (
            <button className="ya" disabled={busy} onClick={() => void run(startYandex)}>
              <img src={yandex} width="22" height="22" alt="" />
              Войти с Яндекс ID
            </button>
          )}
          <button className="main" disabled={busy} onClick={() => navigate('login')}>
            Войти через почту
          </button>
          <button className="signup" disabled={busy} onClick={() => navigate('register')}>
            Зарегистрировать аккаунт
          </button>
        </div>
        {legal}
      </main>
    )
  }

  const lead = {
    register: 'Отправим код подтверждения на вашу почту.',
    login: 'Войдите в свой аккаунт Staffly.',
    forgot: 'Укажите почту аккаунта, чтобы получить код для смены пароля.',
    verify: 'Введите код из письма на ' + email,
    reset: 'Введите код из письма на ' + email,
    connect: 'Введите пароль Staffly для привязки Яндекса к ' + email,
    provider: 'Создайте аккаунт с почтой ' + email,
  }
  return (
    <main id="flow" className="entry" key={step}>
      <AuthWave />
      <div className="line">
        <button aria-label="Назад" disabled={busy} onClick={back}>
          <Icon name="back" />
        </button>
        {step !== 'login' && step !== 'connect' && step !== 'provider' && (
          <small>Шаг {hasCode ? 2 : 1} из 2</small>
        )}
      </div>
      <h1>{titles[step]}</h1>
      <p className="lead">{hint || lead[step]}</p>
      <form onSubmit={submit}>
        {hasCode && (
          <CodeField key={until} until={until} busy={busy} resend={() => void run(() => requestCode(true))} />
        )}
        <div className="group">
          {(isStart || step === 'forgot') && (
            <div className="cell">
              <Icon name="mail" />
              <input
                type="email"
                placeholder="Электронная почта"
                aria-label="Электронная почта"
                name="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={email}
                readOnly={busy}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}
          {(step === 'login' || step === 'connect') && <PasswordField label="Пароль" existing />}
          {hasCode && (
            <>
              <PasswordField label={step === 'reset' ? 'Новый пароль' : 'Придумайте пароль'} />
              <PasswordField label="Повторите пароль" repeat />
            </>
          )}
        </div>
        {hasCode && <div className="caption">От 15 до 128 символов. Можно использовать пробелы.</div>}
        {needsConsent && (
          <>
            <div className="check">
              <input
                id="consent"
                type="checkbox"
                checked={accepted}
                disabled={!versions || busy}
                onChange={(e) => setAccepted(e.target.checked)}
                aria-label="Согласие на обработку данных"
              />
              <span>
                <label htmlFor="consent">Даю </label>
                <LegalLink name="consent">согласие на обработку данных</LegalLink>
              </span>
            </div>
            <div className="check">
              <input
                id="terms"
                type="checkbox"
                checked={terms}
                disabled={!versions || busy}
                onChange={(e) => setTerms(e.target.checked)}
                aria-label="Условия использования"
              />
              <span>
                <label htmlFor="terms">Принимаю </label>
                <LegalLink name="terms">условия использования</LegalLink>
              </span>
            </div>
          </>
        )}
        {step === 'login' && (
          <button type="button" className="link" disabled={busy} onClick={() => navigate('forgot')}>
            Забыли пароль?
          </button>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {creating && !versions && error ? (
          <button
            className="main"
            type="button"
            onClick={() => {
              setError('')
              setRetry((x) => x + 1)
            }}
          >
            Повторить подключение
          </button>
        ) : (
          <button className="main" type="submit" disabled={busy || (creating && !versions)}>
            {busy
              ? 'Подождите…'
              : step === 'login'
                ? 'Войти'
                : step === 'connect'
                  ? 'Подключить Яндекс'
                  : step === 'reset'
                    ? 'Сохранить пароль'
                    : step === 'verify' || step === 'provider'
                      ? 'Создать аккаунт'
                      : 'Получить код'}
          </button>
        )}
      </form>
      {isStart && (
        <div className="pair">
          {step === 'login' ? 'Нет аккаунта?' : 'Уже есть аккаунт?'}
          <button disabled={busy} onClick={() => navigate(step === 'login' ? 'register' : 'login')}>
            {step === 'login' ? 'Регистрация' : 'Войти'}
          </button>
        </div>
      )}
      {legal}
    </main>
  )
}
