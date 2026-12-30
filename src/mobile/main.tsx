import { changeTabSession } from '../app/forms/draft-storage'
import { AuthWave } from './features/auth/AuthWave'
import { useEffect, useState, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import Auth from './features/auth/Auth'
import WorkspaceShell from './app/WorkspaceShell'
import { Brand } from './components/controls'
import { setBars, perform, messageOf, codeOf, type Identity } from '../platform/android'

import './styles/tokens.css'
import './styles/base.css'
import './styles/auth.css'
import './styles/organizations.css'
import './styles/controls.css'
import './styles/header.css'
import './styles/dock.css'
import './styles/profile.css'
import './styles/layout.css'
import './styles/forms.css'

document.documentElement.dataset.theme =
  localStorage.getItem('appearance') ??
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

export function MobileApp() {
  const [user, setUser] = useState<Identity | null>()
  useEffect(() => {
    setBars(user ? (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light') : 'entry')
  }, [user])
  const [notice, setNotice] = useState<string>()
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState(0)
  const install = useCallback((identity: Identity | null) => {
    changeTabSession(identity?.id ?? null)
    setUser(identity)
  }, [])
  const exit = useCallback((message: string) => {
    setNotice(message)
    install(null)
  }, [install])
  useEffect(() => {
    let active = true
    perform('restore')
      .then((result) => active && install(result.user ?? null))
      .catch((e) => {
        if (!active) return
        if (codeOf(e) === '401') exit('Войдите снова.')
        else setFailure(messageOf(e))
      })
    return () => { active = false }
  }, [attempt, exit, install])
  if (user === undefined && !failure)
    return (
      <main id="flow" className="work entry">
        <div className="splash">
          <AuthWave />
          <Brand />
          <div className="progress" role="status" aria-label="Загрузка" />
        </div>
      </main>
    )
  if (user === undefined)
    return (
      <main id="flow" className="entry">
        <Brand />
        {failure ? (
          <>
            <p role="alert">{failure}</p>
            <button
              className="main"
              onClick={() => {
                setFailure('')
                setAttempt((x) => x + 1)
              }}
            >
              Повторить
            </button>
            <button
              className="link"
              onClick={() => {
                void perform('logout').then(
                  () => exit(''),
                  () => exit('Сеанс удалён на телефоне.'),
                )
              }}
            >
              Выйти на этом устройстве
            </button>
          </>
        ) : null}
      </main>
    )
  return user ? (
    <WorkspaceShell key={user.id} user={user} onExit={exit} />
  ) : (
    <Auth notice={notice ?? ''} onSuccess={install} />
  )
}
createRoot(document.getElementById('root')!).render(<MobileApp />)
