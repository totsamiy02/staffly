import { useEffect } from 'react'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

export function useBack(back?: () => void) {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const handle = App.addListener('backButton', () => {
      if (back) back()
      else void App.minimizeApp()
    })
    return () => {
      void handle.then((h) => h.remove())
    }
  }, [back])
}
