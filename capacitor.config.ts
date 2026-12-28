import type { CapacitorConfig } from '@capacitor/cli'

/**
 * NUTRIX — app Android (Capacitor).
 * O WebView nativo carrega o NUTRIX publicado (Next.js + Turso), mantendo login, dados e IA no servidor.
 * Ícone, splash e cores nativas ficam em android/app/src/main/res (gerados por `npx capacitor-assets generate --android`).
 */
const config: CapacitorConfig = {
  appId: 'com.nutrix.app',
  appName: 'NUTRIX',
  webDir: 'public',
  backgroundColor: '#060809',
  server: {
    url: 'https://nutrix-osi7.onrender.com',
    androidScheme: 'https',
    cleartext: false,
    allowNavigation: ['nutrix-osi7.onrender.com', '*.onrender.com', 'accounts.google.com', 'github.com'],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#060809',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#060809',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#060809',
      overlaysWebView: false,
    },
  },
}

export default config
