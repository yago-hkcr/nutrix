import type { Metadata, Viewport } from 'next'
import './globals.css'
import { ToastProvider } from '@/components/ui'
import { PwaRegister } from '@/components/pwa-register'

export const metadata: Metadata = {
  title: 'NUTRIX — Your body. Your performance.',
  description: 'Plataforma inteligente de nutrição esportiva: cálculos científicos, banco mundial de alimentos, scanner por IA e planejamento alimentar personalizado.',
  manifest: '/manifest.webmanifest',
  applicationName: 'NUTRIX',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'NUTRIX',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192' }],
  },
}

export const viewport: Viewport = {
  themeColor: '#080808',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // Enquadramento automático em telas com notch/barra de gestos (safe-area) e teclado virtual
  viewportFit: 'cover',
  colorScheme: 'dark',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
        {/* Analytics leve e anônimo da plataforma WorkBuddy (opcional; não bloqueia o app) */}
        <script async src="https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-analytics@latest/lib/analytics.global.js"></script>
      </head>
      <body>
        <ToastProvider>
          {children}
          <PwaRegister />
        </ToastProvider>
      </body>
    </html>
  )
}
