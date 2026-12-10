import { useId } from 'react'

type Props = {
  consentData: boolean
  consentTerms: boolean
  onData: (value: boolean) => void
  onTerms: (value: boolean) => void
  attempted: boolean
}

export function AuthPrivacyLink() {
  return <a href="/privacy-policy" target="_blank" rel="noopener">Политика обработки данных</a>
}

export function RegistrationPrivacyNotice() {
  return <p className="auth__legal">Staffly использует email для отправки кода. <AuthPrivacyLink /></p>
}

export function YandexPrivacyNotice() {
  return <p className="auth__legal">Яндекс передаст данные профиля для входа. <AuthPrivacyLink /></p>
}

export default function AuthConsents({ consentData, consentTerms, onData, onTerms, attempted }: Props) {
  const data = useId(), terms = useId()
  const missingData = attempted && !consentData
  const missingTerms = attempted && !consentTerms
  return <div className="auth__consents">
    <div className="auth__check">
      <input id={data} type="checkbox" checked={consentData} onChange={event => onData(event.target.checked)}
        aria-required="true" aria-invalid={missingData} aria-describedby={missingData ? `${data}-document ${data}-error` : `${data}-document`} />
      <span><label htmlFor={data}>Даю отдельное согласие на обработку данных для создания аккаунта.</label>{' '}<a id={`${data}-document`} href="/personal-data-consent" target="_blank" rel="noopener">Текст согласия</a></span>
    </div>
    {missingData && <p id={`${data}-error`} className="auth__error" role="alert">Подтвердите согласие на обработку данных.</p>}
    <div className="auth__check">
      <input id={terms} type="checkbox" checked={consentTerms} onChange={event => onTerms(event.target.checked)}
        aria-required="true" aria-invalid={missingTerms} aria-describedby={missingTerms ? `${terms}-document ${terms}-error` : `${terms}-document`} />
      <span><label htmlFor={terms}>Принимаю условия использования аккаунта.</label>{' '}<a id={`${terms}-document`} href="/terms" target="_blank" rel="noopener">Пользовательское соглашение</a></span>
    </div>
    {missingTerms && <p id={`${terms}-error`} className="auth__error" role="alert">Примите пользовательское соглашение.</p>}
  </div>
}
