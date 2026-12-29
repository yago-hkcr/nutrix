'use client'

import { useEffect } from 'react'

/**
 * Ajustes que só rodam dentro do app Android (Capacitor): esconde o splash nativo quando o app
 * terminou de montar, fixa o estilo da barra de status, trata o botão Voltar do Android
 * (fecha modal aberto → volta no histórico → sai do app) e ativa o modo "app" no CSS
 * (sem seleção de texto, sem brilho de toque, sem overscroll de navegador).
 */
export function NativeBootstrap() {
  useEffect(() => {
    const cap = (window as any).Capacitor
    if (!cap?.isNativePlatform?.()) return
    document.documentElement.classList.add('native-app')

    let disposed = false
    let removeBack: (() => void) | null = null

    ;(async () => {
      try {
        const { SplashScreen } = await import('@capacitor/splash-screen')
        await SplashScreen.hide({ fadeOutDuration: 200 } as any)
      } catch {}
      try {
        const { StatusBar, Style } = await import('@capacitor/status-bar')
        await StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
      } catch {}
      try {
        const { App } = await import('@capacitor/app')
        const handle = await App.addListener('backButton', ({ canGoBack }) => {
          const dialog = document.querySelector('[role="dialog"]')
          if (dialog) {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
            return
          }
          if (canGoBack && window.history.length > 1) window.history.back()
          else App.exitApp()
        })
        if (disposed) handle.remove()
        else removeBack = () => handle.remove()
      } catch {}
    })()

    return () => {
      disposed = true
      removeBack?.()
    }
  }, [])

  return null
}
