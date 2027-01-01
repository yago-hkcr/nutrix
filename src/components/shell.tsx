'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  Activity,
  Apple,
  BookOpen,
  Calculator,
  ChefHat,
  Droplets,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ScanLine,
  Shield,
  User,
  X,
} from 'lucide-react'
import { apiFetch } from '@/lib/client/api'
import { LocalSyncBadge } from '@/components/local-sync-badge'
import { PageSkeleton } from './ui'
import { NutrixLogo, NutrixMark } from './brand'
import { OBJECTIVES } from '@/lib/nutrition/types'
import { t } from '@/lib/i18n'

export interface SessionState {
  user: { id: number; name: string; email: string; role: 'user' | 'admin'; locale: string; created_at?: string }
  profile: any
  currentGoal: any
  refresh: () => Promise<void>
  logout: () => Promise<void>
}

const SessionContext = createContext<SessionState | null>(null)

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession usado fora do provedor')
  return ctx
}

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/diario', label: 'Diário alimentar', icon: BookOpen },
  { href: '/plano', label: 'Plano alimentar', icon: ChefHat },
  { href: '/scanner', label: 'Scanner IA', icon: ScanLine },
  { href: '/alimentos', label: 'Alimentos', icon: Apple },
  { href: '/cadastrar', label: 'Cadastrar alimento', icon: Calculator },
  { href: '/assistente', label: 'Assistente IA', icon: MessageSquare },
  { href: '/evolucao', label: 'Evolução & Treinos', icon: Activity },
]

const MOBILE_NAV = [
  { href: '/dashboard', label: 'Início', icon: LayoutDashboard },
  { href: '/diario', label: 'Diário', icon: BookOpen },
  { href: '/scanner', label: 'Scanner', icon: ScanLine, highlight: true },
  { href: '/plano', label: 'Dieta', icon: ChefHat },
  { href: '/evolucao', label: 'Evolução', icon: Activity },
]

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/diario': 'Diário alimentar',
  '/plano': 'Plano alimentar',
  '/scanner': 'Scanner IA',
  '/alimentos': 'Alimentos',
  '/cadastrar': 'Calculadora nutricional',
  '/assistente': 'Assistente IA',
  '/evolucao': 'Evolução & Treinos',
  '/perfil': 'Perfil & Configurações',
  '/admin': 'Painel Admin',
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [state, setState] = useState<{ user: any; profile: any; currentGoal: any } | null>(null)
  const [loading, setLoading] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/me')
      if (!res.authenticated) {
        try { window.localStorage.removeItem('nutrix_session_cache_v1') } catch {}
        router.replace('/')
        return
      }
      const nextState = { user: res.user, profile: res.profile, currentGoal: res.currentGoal }
      try {
        window.localStorage.setItem('nutrix_session_cache_v1', JSON.stringify({ ...nextState, cachedAt: Date.now() }))
      } catch {}
      setState(nextState)
    } catch (err: any) {
      // Sessão realmente inválida: volta para a landing.
      if (err?.status === 401) {
        try { window.localStorage.removeItem('nutrix_session_cache_v1') } catch {}
        router.replace('/')
        return
      }
      // Sem rede/Render hibernando: abre com a última sessão conhecida neste aparelho
      // (o diário e a hidratação continuam funcionando pelo banco local-first).
      try {
        const raw = window.localStorage.getItem('nutrix_session_cache_v1')
        const cached = raw ? JSON.parse(raw) : null
        if (cached?.user) {
          setState({ user: cached.user, profile: cached.profile, currentGoal: cached.currentGoal })
          return
        }
      } catch {}
      router.replace('/')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    setDrawerOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!loading && state && state.profile && !state.profile.onboardingCompleted) {
      router.replace('/onboarding')
    }
  }, [loading, state, router])

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    try { window.localStorage.removeItem('nutrix_session_cache_v1') } catch {}
    try {
      const { getBrowserLocalDb } = await import('@/lib/local-db/browser')
      const db = await getBrowserLocalDb()
      await db.setMeta('activeUserId', null)
    } catch {}
    router.replace('/')
  }, [router])

  if (loading || !state || (state.profile && !state.profile.onboardingCompleted)) {
    return (
      <div className="min-h-screen bg-[#060809] p-6 md:p-10 flex items-center justify-center">
        <div className="w-full max-w-5xl"><PageSkeleton /></div>
      </div>
    )
  }

  const objectiveLabel = OBJECTIVES.find((o) => o.value === (state.currentGoal?.objective || state.profile?.objective))?.short || 'Sem meta'
  const currentTitle = Object.entries(PAGE_TITLES).find(([href]) => pathname.startsWith(href))?.[1] || 'Dashboard'

  const navKeyMap: Record<string, string> = {
    '/dashboard': 'nav.dashboard',
    '/diario': 'nav.diary',
    '/plano': 'nav.planner',
    '/scanner': 'nav.scanner',
    '/alimentos': 'nav.foods',
    '/assistente': 'nav.assistant',
    '/evolucao': 'nav.evolution',
    '/admin': 'nav.admin',
    '/perfil': 'nav.profile',
  }

  const navLink = (item: { href: string; label: string; icon: any }) => {
    const active = pathname.startsWith(item.href)
    const Icon = item.icon
    const label = navKeyMap[item.href] ? t(state.user.locale, navKeyMap[item.href]) : item.label
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className={`group relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium transition-all duration-200 ${
          active
            ? 'bg-gradient-to-r from-[#d6ff3f]/[0.13] via-[#d6ff3f]/[0.05] to-transparent text-white'
            : 'text-nx-muted hover:text-white hover:bg-white/[0.035]'
        }`}
      >
        {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#d6ff3f] shadow-[0_0_12px_rgba(214,255,63,0.8)]" />}
        <Icon className={`w-[18px] h-[18px] shrink-0 transition-colors ${active ? 'text-[#d6ff3f]' : 'text-nx-dim group-hover:text-white'}`} />
        <span className="truncate">{label}</span>
        {item.href === '/scanner' && !active && (
          <span className="ml-auto text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded-md bg-[#d6ff3f]/[0.12] text-[#d6ff3f] border border-[#d6ff3f]/20">IA</span>
        )}
      </Link>
    )
  }

  return (
    <SessionContext.Provider value={{ ...state, refresh, logout }}>
      <div className="min-h-screen flex">
        {/* Sidebar Desktop */}
        <aside className="hidden lg:flex flex-col w-[264px] shrink-0 border-r border-white/[0.06] bg-[#080a0c]/85 backdrop-blur-xl sticky top-0 h-screen">
          <div className="px-5 pt-6 pb-5">
            <Link href="/dashboard" className="inline-flex" aria-label="NUTRIX — Dashboard">
              <NutrixLogo size={38} />
            </Link>
          </div>

          <div className="px-5 pb-2">
            <span className="text-[10px] uppercase tracking-[0.2em] text-nx-dim font-semibold">Plataforma</span>
          </div>
          <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map(navLink)}
            {state.user.role === 'admin' && (
              <div className="pt-4 mt-4 border-t border-white/[0.06]">
                <div className="px-3.5 pb-2 text-[10px] uppercase tracking-[0.2em] text-nx-dim font-semibold">Administração</div>
                {navLink({ href: '/admin', label: 'Painel Admin', icon: Shield })}
              </div>
            )}
          </nav>

          <div className="p-3 border-t border-white/[0.06] space-y-1">
            <div className="mx-1 mb-2 p-3 rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.01]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#d6ff3f] to-[#9fd62a] text-[#0a0c06] flex items-center justify-center font-display font-bold text-sm shrink-0">
                  {state.user.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-white truncate">{state.user.name}</div>
                  <div className="text-[11px] text-nx-muted flex items-center gap-1.5 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#d6ff3f]" /> Meta: {objectiveLabel}
                  </div>
                </div>
              </div>
            </div>
            {navLink({ href: '/perfil', label: 'Perfil & Configurações', icon: User })}
            <button
              onClick={logout}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] text-nx-muted hover:text-[#ff7b7b] hover:bg-[#ff5c5c]/[0.07] transition-colors"
            >
              <LogOut className="w-[18px] h-[18px]" /> Sair
            </button>
          </div>
        </aside>

        {/* Conteúdo principal */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Topbar */}
          <header className="sticky top-0 z-30 border-b border-white/[0.06] nx-glass pt-safe">
            <div className="h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <button onClick={() => setDrawerOpen(true)} className="lg:hidden p-2 -ml-1 rounded-xl text-white hover:bg-white/[0.06]" aria-label="Abrir menu">
                <Menu className="w-5 h-5" />
              </button>
              <div className="lg:hidden flex items-center gap-2">
                <NutrixMark size={30} />
                <span className="font-display font-bold text-white tracking-tight">NUTRIX</span>
              </div>
              <div className="hidden lg:flex items-center gap-3 min-w-0">
                <span className="text-[13px] text-nx-muted truncate">
                  {t(state.user.locale, 'common.welcome')}, <span className="text-white font-medium">{state.user.name.split(' ')[0]}</span>
                </span>
                <span className="text-white/15">/</span>
                <span className="text-[13px] text-white/80 font-medium truncate">{currentTitle}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-2.5">
              <LocalSyncBadge userId={state.user.id} />
              {state.currentGoal && (
                <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#d6ff3f] shadow-[0_0_8px_rgba(214,255,63,0.9)]" />
                  <span className="font-mono-num text-white font-medium">{state.currentGoal.calories_kcal} kcal</span>
                  <span className="text-nx-dim">/ dia</span>
                </div>
              )}
              <Link
                href="/evolucao?tab=hidratacao"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] text-xs text-nx-muted hover:text-white hover:border-white/[0.16] transition-colors"
              >
                <Droplets className="w-3.5 h-3.5 text-[#5ea9ff]" /> Água
              </Link>
              <Link
                href="/perfil"
                aria-label="Abrir perfil"
                className="w-9 h-9 rounded-xl bg-gradient-to-br from-white/[0.14] to-white/[0.04] border border-white/[0.1] flex items-center justify-center text-xs font-semibold text-white hover:border-[#d6ff3f]/50 transition-colors"
              >
                {state.user.name.charAt(0).toUpperCase()}
              </Link>
            </div>
            </div>
          </header>

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-safe-nav max-w-[1440px] w-full mx-auto min-w-0">
            <div key={pathname} className="animate-fade-in min-w-0">{children}</div>
          </main>
        </div>

        {/* Bottom Nav Mobile — respeita a safe-area inferior (barra de gestos do iPhone/Android) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 nx-glass border-t border-white/[0.08] pb-safe">
          <div className="h-[66px] flex items-center justify-around px-1">
            {MOBILE_NAV.map((item) => {
              const active = pathname.startsWith(item.href)
              const Icon = item.icon
              if (item.highlight) {
                return (
                  <Link key={item.href} href={item.href} className="flex flex-col items-center justify-center min-w-[60px] min-h-[48px] -mt-5" aria-label={item.label}>
                    <div className={`w-[52px] h-[52px] rounded-2xl flex items-center justify-center transition-transform active:scale-95 ${active ? 'ring-2 ring-[#d6ff3f]/50 ring-offset-2 ring-offset-[#060809]' : ''} bg-[linear-gradient(180deg,#e6ff7a_0%,#c9ef35_100%)] shadow-[0_10px_28px_-6px_rgba(214,255,63,0.55),0_1px_0_rgba(255,255,255,0.5)_inset]`}>
                      <Icon className="w-6 h-6 text-[#0a0c06]" />
                    </div>
                    <span className="text-[10px] text-white font-medium mt-0.5">{item.label}</span>
                  </Link>
                )
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative flex flex-col items-center justify-center gap-1 min-w-[56px] min-h-[48px] px-2 py-1 rounded-xl transition-colors ${active ? 'text-[#d6ff3f]' : 'text-nx-muted'}`}
                >
                  <Icon className="w-[21px] h-[21px]" />
                  <span className="text-[10px] font-medium">{item.label}</span>
                  {active && <span className="absolute top-0 w-6 h-[2px] rounded-full bg-[#d6ff3f]" />}
                </Link>
              )
            })}
          </div>
        </nav>

        {/* Drawer Mobile */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden bg-black/70 backdrop-blur-sm animate-fade-in" onClick={() => setDrawerOpen(false)}>
            <div
              className="w-[290px] max-w-[86vw] h-full bg-[#0a0d0f] border-r border-white/[0.08] p-4 pt-safe pb-safe flex flex-col overflow-y-auto animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6 px-2 pt-2">
                <NutrixLogo size={34} />
                <button onClick={() => setDrawerOpen(false)} className="p-2 rounded-xl text-nx-muted hover:text-white hover:bg-white/[0.06]" aria-label="Fechar menu">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1 flex-1 overflow-y-auto">
                {NAV_ITEMS.map(navLink)}
                <div className="pt-4 mt-4 border-t border-white/[0.06] space-y-1">
                  {navLink({ href: '/perfil', label: 'Perfil & LGPD', icon: User })}
                  {state.user.role === 'admin' && navLink({ href: '/admin', label: 'Painel Admin', icon: Shield })}
                </div>
              </nav>
              <button onClick={logout} className="mt-4 flex items-center gap-2 px-3 py-3 rounded-xl text-sm text-[#ff7b7b] hover:bg-[#ff5c5c]/[0.08]">
                <LogOut className="w-4 h-4" /> Encerrar sessão
              </button>
            </div>
          </div>
        )}
      </div>
    </SessionContext.Provider>
  )
}
