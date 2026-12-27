import { Link } from 'react-router-dom'
import logo from '../../assets/images/logo/staffly-logo.svg'
import { legalLinks, useLegalOperator } from '../../pages/legal/legal-data.ts'
import './footer.scss'

export default function Footer({ onCookieSettings }: { onCookieSettings: () => void }) {
  const operator = useLegalOperator().data
  return <footer className="footer">
    <div className="container footer__container">
      <div className="footer__brand">
        <Link to="/" aria-label="Staffly — главная"><img src={logo} alt="" /></Link>
        <p>Расписание, заявки и документы команды.</p>
      </div>
      <nav className="footer__navigation" aria-label="Навигация в подвале">
        <div className="footer__column">
          <h2>Документы</h2>
          <ul>{legalLinks.map(link => <li key={link.href}><Link to={link.href}>{link.label}</Link></li>)}</ul>
        </div>
        <div className="footer__column">
          <h2>Поддержка и настройки</h2>
          <ul>
            <li><Link to="/contacts">Контакты и реквизиты</Link></li>
            <li><Link to="/cookie-policy">Политика cookie</Link></li>
            <li><button className="footer__settings" type="button" aria-haspopup="dialog" onClick={onCookieSettings}>Настройки cookie</button></li>
            <li><Link to="/licenses">Лицензии материалов</Link></li>
            <li><Link to="/guide">Справочник</Link></li>
          </ul>
        </div>
      </nav>
    </div>
    <div className="container footer__bottom">
      <p>© {new Date().getFullYear()} Staffly</p>
      <p><Link to="/contacts">{operator?.name ?? 'Контакты оператора Staffly'}</Link></p>
    </div>
  </footer>
}
