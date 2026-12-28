import { perform, type Identity } from '../../../platform/android'
import type { Panel } from '../../app/WorkspaceShell'
import { Load } from '../../components/Load'
import { LegalLink } from '../../components/controls'
import { Alerts } from '../notifications/Alerts'
import type { Save } from './Profile'
import { Profile } from './Profile'
import { Sessions } from './Sessions'
import { Security } from './Security'
import { Delete } from './Delete'
import { Journal } from './Journal'

export function Account({ panel, user, saved }: { panel: Panel; user: Identity } & Save) {
  switch (panel) {
    case 'support':
      return (
        <div className="group">
          <p>
            <LegalLink name="contacts">Контакты поддержки</LegalLink>
          </p>
          <p>
            <LegalLink name="guide">Справочник</LegalLink>
          </p>
          <p>
            <LegalLink name="privacy">Политика конфиденциальности</LegalLink>
          </p>
          <p>
            <LegalLink name="terms">Условия использования</LegalLink>
          </p>
          <p>
            <LegalLink name="consent">Согласие на обработку данных</LegalLink>
          </p>
        </div>
      )
    case 'profile':
      return (
        <Load get={() => perform('profile')}>
          {(v) =>
            v.user.id === user.id ? (
              <Profile data={v.user} saved={saved} />
            ) : (
              <p role="alert">Сменился аккаунт.</p>
            )
          }
        </Load>
      )
    case 'password':
    case 'email':
    case 'yandex':
      return <Security tab={['password', 'email', 'yandex'].indexOf(panel)} />
    case 'sessions':
      return <Sessions />
    case 'delete':
      return <Delete />
    case 'history':
    case 'privacy':
      return <Journal privacy={panel === 'privacy'} />
    case 'alerts':
      return <Alerts user={user.id} />
    default:
      return null
  }
}
