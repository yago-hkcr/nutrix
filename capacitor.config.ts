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
    // /start decide no servidor: sessão válida → dashboard direto (sem carregar a landing inteira).
    url: 'https://nutrix-osi7.onrender.com/start',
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
      // O splash nativo aparece na hora; o app chama SplashScreen.hide() assim que monta.
      // O auto-hide em 30s é só proteção caso a página não carregue.
      launchShowDuration: 30000,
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
    // Android 15+ (targetSdk 36) força edge-to-edge: o plugin SystemBars injeta as variáveis
    // --safe-area-inset-* no WebView (usadas pelo CSS .pt-safe/.pb-safe/.pb-safe-nav).
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
      hidden: false,
    },
  },
}

export default config
