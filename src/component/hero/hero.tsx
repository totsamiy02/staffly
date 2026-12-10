import { BlackButton, WhiteButton } from '../ui/btn/button'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth/auth-context.tsx'
import './hero.scss'

function Hero() {
  const navigate = useNavigate()
  const { user } = useAuth()
  return (
    <section className="hero" id="about">
      <div className="container hero__container">
        <div className="hero__copy">
        <h1>Расписание и заявки<br />одной команды</h1>
        <p>Планируйте смены по точкам, согласовывайте заявки и проверяйте табель.</p>

        <div className="hero__actions">
          <BlackButton onClick={() => navigate(user ? '/app' : '/auth?mode=register')}>{user ? 'Мои организации' : 'Создать аккаунт'}</BlackButton>
          {user ? <WhiteButton onClick={() => navigate('/app/organizations/new')}>Создать организацию</WhiteButton> : <a className="button button--white" href="#benefits">Посмотреть возможности</a>}
        </div>
        </div>
        <div className="hero__preview" aria-hidden="true">
          <div className="hero__preview-calendar"><strong>Расписание команды</strong><div className="hero__preview-days">{['Пн','Вт','Ср','Чт','Пт'].map(day => <span key={day}>{day}</span>)}</div><div className="hero__preview-shifts">{Array.from({ length: 20 }, (_, index) => <i className={index % 3 ? 'is-shift' : ''} key={index} />)}</div></div>
          <div className="hero__preview-people"><strong>Сотрудники</strong>{['Анна','Михаил','София'].map((name, index) => <div key={name}><b>{name[0]}</b><span>{name}<i style={{ width: `${65 + index * 12}%` }} /></span></div>)}</div>
          <div className="hero__preview-documents"><span>✓</span><strong>Документы</strong><i /><i /></div>
        </div>
      </div>
    </section>
  )
}

export default Hero
