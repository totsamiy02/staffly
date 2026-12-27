import { BlackButton, WhiteButton } from '../ui/btn/button'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth/auth-context.tsx'
import ModuleIcon from '../ui/module-icon.tsx'
import './hero.scss'

const week = [
  { day: 'Пн', date: 14, shifts: [['08:00–15:00', 'Анна', 'center'], ['09:00–17:00', 'Михаил', 'north']] },
  { day: 'Вт', date: 15, shifts: [['08:00–15:00', 'София', 'center']] },
  { day: 'Ср', date: 16, shifts: [['10:00–18:00', 'Михаил', 'north'], ['12:00–20:00', 'Анна', 'center']] },
  { day: 'Чт', date: 17, shifts: [['08:00–15:00', 'София', 'center'], ['10:00–18:00', 'Михаил', 'north']] },
  { day: 'Пт', date: 18, shifts: [['09:00–17:00', 'Анна', 'north'], ['12:00–20:00', 'София', 'center']] },
]

const locations: Record<string, string> = { center: 'Кофейня «Центр»', north: 'Кофейня «Север»' }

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
        <figure className="hero__week" aria-label="Пример расписания на неделю">
          <figcaption className="hero__week-heading">
            <span className="hero__week-mark"><ModuleIcon section="schedule" /></span>
            <span><strong>Расписание команды</strong><small>14–18 декабря</small></span>
            <span className="hero__week-mode">Неделя</span>
          </figcaption>
          <div className="hero__week-grid">
            {week.map(({ day, date, shifts }) => <div className="hero__week-day" key={date}>
              <span>{day} <b>{date}</b></span>
              {shifts.map(([time, name, point]) => <div className={`hero__week-shift hero__week-${point}`} key={time} aria-label={`${name}, ${time}, ${locations[point]}`}>
                <strong>{time}</strong><span>{name}</span>
              </div>)}
            </div>)}
          </div>
          <div className="hero__week-legend">
            {Object.entries(locations).map(([id, name]) => <span className={`hero__week-${id}`} key={id}>{name}</span>)}
          </div>
        </figure>
      </div>
    </section>
  )
}

export default Hero
