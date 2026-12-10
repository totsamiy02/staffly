import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

export default function MinorInvitationNotice({ onBack }: { onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => { heading.current?.focus() }, [])
  return <section className="minor-invitation-step">
    <h3 ref={heading} tabIndex={-1}>Основание обработки</h3>
    <p>Организация определяет основание допуска к работе и обработки данных. Если требуется согласие законного представителя, организация проверяет его полномочия по утверждённому порядку.</p>
    <div className="minor-invitation-step__warning" role="status">
      <strong>Оформление пока недоступно</strong>
      <p>Дождитесь утверждения основания и порядка подтверждения полномочий представителя. Поля для сведений о ребёнке и документах закрыты.</p>
    </div>
    <Link to="/privacy-policy#employees" target="_blank" rel="noopener">Правила обработки данных сотрудников</Link>
    <div><button className="app-secondary" type="button" onClick={onBack}>Вернуться к приглашению</button></div>
  </section>
}
