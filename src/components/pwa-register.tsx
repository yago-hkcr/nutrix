'use client'
import { useEffect } from 'react'

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    const register = () => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
        // Modo silencioso: falha de SW em ambiente de dev não impede o uso do app
      })
    }
    // Se a hidratação acontecer depois do evento load, registra imediatamente
    // (antes, o app podia nunca registrar o service worker e perder o shell em cache).
    if (document.readyState === 'complete') {
      register()
      return
    }
    window.addEventListener('load', register)
    return () => window.removeEventListener('load', register)
  }, [])
  return null
}
