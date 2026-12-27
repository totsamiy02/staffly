import { Link, useLocation } from 'react-router-dom'
import { useLegalOperator } from './legal-data.ts'
import LegalDocument from './components/legal-document.tsx'

export default function ContactsPage() {
  const { data: operator, isPending, isError } = useLegalOperator()
  const accountClosed = useLocation().hash === '#account-closed'
  const fields = [
    ['Наименование / ФИО', operator?.name],
    ['ИНН', operator?.inn],
    ['ОГРН или ОГРНИП', operator?.registrationNumber],
    ['Адрес', operator?.address],
    ['Почта оператора', operator?.privacyEmail && <a key="privacy" href={`mailto:${operator.privacyEmail}`}>{operator.privacyEmail}</a>],
    ['Поддержка', operator?.supportEmail && <a key="support" href={`mailto:${operator.supportEmail}`}>{operator.supportEmail}</a>],
  ] as const
  return <LegalDocument title="Контакты и реквизиты" description="Как связаться с владельцем сервиса и оператором персональных данных." publication="contacts" appendPublication sidebar={<>
    {accountClosed && <section id="account-closed" className="legal-card" role="status"><h2>Доступ к аккаунту закрыт</h2><p>Сеансы завершены. За сведениями о дальнейшем хранении и результате обработки обратитесь к оператору.</p></section>}
    {(!operator?.name || !operator.privacyEmail) && <section className="legal-card legal-card--notice"><h2>Реквизиты ожидают подтверждения</h2><p>Оператор публикует сведения и внешнюю почту после проверки.</p></section>}
    <section className="legal-card"><h2>Сведения, исправление и удаление</h2><p>Отправьте обращение из личного кабинета и следите за его статусом.</p><p><Link to="/app/settings?section=data">Открыть «Мои данные»</Link></p></section>
  </>} sections={[{ id: 'operator', title: 'Оператор Staffly', content: <>
    {isError && <p role="alert">Сейчас реквизиты недоступны.</p>}
    <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? (isPending ? 'Загрузка…' : 'Ожидает публикации')}</dd></div>)}</dl>
  </> }]} />
}
