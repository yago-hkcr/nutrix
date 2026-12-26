import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        nx: {
          bg: '#060809',
          surface: '#0C0F11',
          elevated: '#13171A',
          border: '#1E2327',
          subtle: '#2C3338',
          text: '#FFFFFF',
          muted: '#9AA3AA',
          dim: '#67707A',
          accent: '#D6FF3F',
          'accent-hover': '#C6F02F',
          danger: '#FF5C5C',
          warn: '#F5B942',
          ok: '#4ADE80',
          info: '#5EA9FF',
          violet: '#A78BFA',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['var(--font-display)', 'Space Grotesk', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '18px',
        '2.5xl': '20px',
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(255,255,255,0.045) inset, 0 24px 48px -28px rgba(0,0,0,0.7)',
        'card-hover': '0 1px 0 0 rgba(255,255,255,0.07) inset, 0 32px 60px -28px rgba(0,0,0,0.8)',
        glow: '0 0 0 1px rgba(214,255,63,0.16), 0 12px 32px -10px rgba(214,255,63,0.35)',
        'glow-sm': '0 8px 24px -10px rgba(214,255,63,0.45)',
        lift: '0 18px 40px -20px rgba(0,0,0,0.85)',
      },
      animation: {
        'fade-in': 'fadeIn 0.35s ease-out both',
        'slide-up': 'slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) both',
        'scale-in': 'scaleIn 0.28s cubic-bezier(0.16, 1, 0.3, 1) both',
        shimmer: 'shimmer 1.8s infinite linear',
        float: 'floatY 7s ease-in-out infinite',
        'pulse-glow': 'pulseGlow 3.2s ease-in-out infinite',
        'spin-slow': 'spin 14s linear infinite',
      },
      keyframes: {
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.96) translateY(6px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        floatY: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        pulseGlow: {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [],
}

export default config
