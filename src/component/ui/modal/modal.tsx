import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { dialogOpener, useDialogFocus } from './dialog-focus.ts'
import './modal.scss'
import './dialog-shell.scss'

type ModalProps = {
  isOpen: boolean
  title: string
  description?: string
  icon?: ReactNode
  children: ReactNode
  actions?: ReactNode
  onClose?: () => void
  className?: string
}

function Modal({ isOpen, title, description, icon, children, actions, onClose, className }: ModalProps) {
  const titleId = useId(), descriptionId = useId(), ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref, isOpen, dialogOpener)
  if (!isOpen) return null

  return createPortal(
    <div className="modal" onPointerDown={event => {
      if (event.button !== 0 || event.target !== event.currentTarget || !onClose) return
      event.preventDefault()
      onClose()
    }}>
      <div ref={ref} tabIndex={-1} className={`modal__content ${className ?? ''}`} onKeyDown={event => {
        if (event.key === 'Escape' && onClose) { event.stopPropagation(); onClose() }
      }} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}>
        <header className="modal__header">
          {icon}
          <div className="modal__heading">
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          {onClose && <button className="modal__close" type="button" onClick={onClose} aria-label="Закрыть окно">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8" /></svg>
          </button>}
        </header>
        <div className="modal__text">{children}</div>
        {actions && <div className="modal__actions">{actions}</div>}
      </div>
    </div>, document.body
  )
}

export default Modal
