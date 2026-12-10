import { Link } from 'react-router-dom'
import LegalDocument from './components/legal-document.tsx'
import { bundledLegalVersions } from '../../shared/legal.ts'

export default function PersonalDataConsent() {
  return <LegalDocument title="Согласие на обработку персональных данных" description="Отдельное согласие для создания учётной записи." bundledVersion={bundledLegalVersions.data} publication="legal:consent" sections={[
    { id: 'purpose', title: 'Данные и цель', content: <p>Я даю оператору Staffly, указанному на странице <Link to="/contacts">Контакты и реквизиты</Link>, согласие на обработку email и данных создаваемого профиля. При регистрации через Яндекс ID это также идентификатор, имя и сведения об аватаре. Цель обработки — создание и ведение моей учётной записи.</p> },
    { id: 'processing', title: 'Действия с данными', content: <p>Оператор использует автоматизированную обработку для записи, хранения, использования, уточнения и удаления этих сведений. Согласие не охватывает рекламные рассылки или обработку рабочих записей организации.</p> },
    { id: 'withdrawal', title: 'Срок и отзыв', content: <p>Согласие действует в период ведения учётной записи или до отзыва. Отзыв можно направить через <Link to="/app/settings?section=data">Мои данные</Link> или по опубликованным <Link to="/contacts">контактам</Link>. При наличии другого применимого основания оператор может продолжить необходимую обработку.</p> },
  ]} />
}
