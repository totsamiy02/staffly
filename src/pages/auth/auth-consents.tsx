import { useId } from 'react'

type Props = {
  consentData: boolean
  consentTerms: boolean
  onData: (value: boolean) => void
  onTerms: (value: boolean) => void
  attempted: boolean
}

export function RegistrationPrivacyNotice() {
  return <p className="auth__legal">Staffly использует email для отправки кода. <a href="/privacy-policy" target="_blank" rel="noopener">Политика обработки данных</a></p>
}

export function YandexPrivacyNotice() {
  return <p className="auth__legal">Яндекс передаст данные профиля для входа. <a href="/privacy-policy" target="_blank" rel="noopener">Политика обработки данных</a></p>
}

export default function AuthConsents({ consentData, consentTerms, onData, onTerms, attempted }: Props) {
  const data = useId(), terms = useId()
  return <div className="auth__consents">
    <div className="auth__check">
      <input id={data} type="checkbox" checked={consentData} onChange={event => onData(event.target.checked)} aria-describedby={`${data}-document`} />
      <span><label htmlFor={data}>Даю отдельное согласие на обработку данных для создания аккаунта.</label>{' '}<a id={`${data}-document`} href="/personal-data-consent" target="_blank" rel="noopener">Текст согласия</a></span>
    </div>
    {attempted && !consentData && <p className="auth__error">Подтвердите согласие на обработку данных.</p>}
    <div className="auth__check">
      <input id={terms} type="checkbox" checked={consentTerms} onChange={event => onTerms(event.target.checked)} aria-describedby={`${terms}-document`} />
      <span><label htmlFor={terms}>Принимаю условия использования аккаунта.</label>{' '}<a id={`${terms}-document`} href="/terms" target="_blank" rel="noopener">Пользовательское соглашение</a></span>
    </div>
    {attempted && !consentTerms && <p className="auth__error">Примите пользовательское соглашение.</p>}
  </div>
}
