import { createContext, useContext, useEffect, type ReactNode } from 'react'
type Kind = 'success' | 'error' | 'info'
export const ToastContext = createContext<(message: string, kind?: Kind, action?: { label: string; href: string }) => void>(() => {})
export function useToast() { return useContext(ToastContext) }
export type FloatingMessage = { id: string; content: ReactNode; duration: number; className: string; deferDuringDialog?: boolean }
type FloatingMessages = {
  enqueue: (message: FloatingMessage) => void
  dismiss: (id: string) => void
  remove: (id: string) => void
  setNavigationOpen: (open: boolean) => void
}

export const FloatingMessagesContext = createContext<FloatingMessages>({
  enqueue: () => {},
  dismiss: () => {},
  remove: () => {},
  setNavigationOpen: () => {},
})
export function useFloatingMessages() { return useContext(FloatingMessagesContext) }
export function useToastFeedback(message: string, error?: string) {
  const toast = useToast()
  useEffect(() => { if (message) toast(message, 'success') }, [message, toast])
  useEffect(() => { if (error) toast(error, 'error') }, [error, toast])
}
