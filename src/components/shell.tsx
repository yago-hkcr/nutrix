'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  Activity,
  Apple,
  BookOpen,
  CalendarCheck,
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
import { PageSkeleton } from './ui'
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
        router.replace('/')
        return
      }
      setState({ user: res.user, profile: res.profile, currentGoal: res.currentGoal })
    } catch {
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
    router.replace('/')
  }, [router])

  if (loading || !state || (state.profile && !state.profile.onboardingCompleted)) {
    return (
      <div className="min-h-screen bg-[#080808] p-6 md:p-10 flex items-center justify-center">
        <div className="w-full max-w-5xl"><PageSkeleton /></div>
      </div>
    )
  }

  const objectiveLabel = OBJECTIVES.find((o) => o.value === (state.currentGoal?.objective || state.profile?.objective))?.short || 'Sem meta'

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
        className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
          active ? 'bg-white/[0.08] text-white border border-white/[0.1]' : 'text-nx-muted hover:text-white hover:bg-white/[0.03] border border-transparent'
        }`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#d4ff3f]' : 'text-nx-dim group-hover:text-white'}`} />
        <span>{label}</span>
        {item.href === '/scanner' && !active && <span className="ml-auto text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#d4ff3f]/15 text-[#d4ff3f]">IA</span>}
      </Link>
    )
  }

  return (
    <SessionContext.Provider value={{ ...state, refresh, logout }}>
      <div className="min-h-screen bg-[#080808] flex">
        {/* Sidebar Desktop */}
        <aside className="hidden lg:flex flex-col w-[248px] shrink-0 border-r border-nx-border bg-[#0a0a0b] sticky top-0 h-screen">
          <div className="p-5 pb-6 flex items-center gap-2.5">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#d4ff3f] flex items-center justify-center font-display font-bold text-[#080808]">N</div>
              <div>
                <div className="font-display text-base font-bold tracking-tight text-white leading-none">NUTRIX</div>
                <div className="text-[9px] uppercase tracking-[0.2em] text-nx-dim mt-1">Your performance</div>
              </div>
            </Link>
          </div>

          <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map(navLink)}
            {state.user.role === 'admin' && (
              <div className="pt-4 mt-4 border-t border-nx-border">
                <div className="px-3.5 pb-2 text-[10px] uppercase tracking-widest text-nx-dim font-semibold">Administração</div>
                {navLink({ href: '/admin', label: 'Painel Admin', icon: Shield })}
              </div>
            )}
          </nav>

          <div className="p-3 border-t border-nx-border space-y-1">
            {navLink({ href: '/perfil', label: 'Perfil & Configurações', icon: User })}
            <button onClick={logout} className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-nx-muted hover:text-[#f25555] hover:bg-[#f25555]/[0.06] transition-colors">
              <LogOut className="w-4 h-4" /> Sair
            </button>
            <div className="px-3.5 pt-3 pb-1 flex items-center gap-2 text-[11px] text-nx-dim">
              <CalendarCheck className="w-3.5 h-3.5 text-[#d4ff3f]" /> Meta: {objectiveLabel}
            </div>
          </div>
        </aside>

        {/* Conteúdo principal */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Topbar */}
          <header className="sticky top-0 z-30 h-16 border-b border-nx-border bg-[#080808]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={() => setDrawerOpen(true)} className="lg:hidden p-2 rounded-lg text-white hover:bg-white/5" aria-label="Abrir menu">
                <Menu className="w-5 h-5" />
              </button>
              <div className="lg:hidden flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#d4ff3f] flex items-center justify-center font-display font-bold text-xs text-[#080808]">N</div>
                <span className="font-display font-bold text-white">NUTRIX</span>
              </div>
              <div className="hidden sm:flex items-center gap-2 text-xs text-nx-muted">
                <span className="text-nx-dim">{t(state.user.locale, 'common.welcome')},</span>
                <span className="text-white font-medium">{state.user.name.split(' ')[0]}</span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {state.currentGoal && (
                <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full border border-nx-border bg-white/[0.02] text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#d4ff3f]" />
                  <span className="font-mono-num text-white font-medium">{state.currentGoal.calories_kcal} kcal</span>
                  <span className="text-nx-dim">/ dia</span>
                </div>
              )}
              <Link href="/evolucao?tab=hidratacao" className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-nx-border bg-white/[0.02] text-xs text-nx-muted hover:text-white transition-colors">
                <Droplets className="w-3.5 h-3.5 text-[#60a5fa]" /> Água
              </Link>
              <Link href="/perfil" className="w-8 h-8 rounded-full bg-white/[0.07] border border-nx-border flex items-center justify-center text-xs font-semibold text-white hover:border-[#d4ff3f]/40 transition-colors">
                {state.user.name.charAt(0).toUpperCase()}
              </Link>
            </div>
          </header>

          <main className="flex-1 px-3.5 sm:px-6 lg:px-8 py-5 sm:py-6 pb-safe-nav max-w-[1400px] w-full mx-auto min-w-0">
            <div key={pathname} className="animate-fade-in min-w-0">{children}</div>
          </main>
        </div>

        {/* Bottom Nav Mobile — respeita a safe-area inferior (barra de gestos do iPhone/Android) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0c0c0e]/95 backdrop-blur-md border-t border-nx-border pb-safe">
          <div className="h-[64px] flex items-center justify-around px-1">
            {MOBILE_NAV.map((item) => {
              const active = pathname.startsWith(item.href)
              const Icon = item.icon
              if (item.highlight) {
                return (
                  <Link key={item.href} href={item.href} className="flex flex-col items-center justify-center min-w-[56px] min-h-[48px] -mt-5" aria-label={item.label}>
                    <div className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg bg-[#d4ff3f]">
                      <Icon className="w-6 h-6 text-[#080808]" />
                    </div>
                    <span className="text-[10px] text-white font-medium mt-0.5">{item.label}</span>
                  </Link>
                )
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-1 min-w-[56px] min-h-[48px] px-2 py-1 rounded-xl ${active ? 'text-[#d4ff3f]' : 'text-nx-muted'}`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] font-medium">{item.label}</span>
                </Link>
              )
            })}
          </div>
        </nav>

        {/* Drawer Mobile */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden bg-black/70 backdrop-blur-sm" onClick={() => setDrawerOpen(false)}>
            <div className="w-72 max-w-[85vw] h-full bg-[#0d0d0f] border-r border-nx-border p-4 pt-safe pb-safe flex flex-col overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-6 px-2">
                <span className="font-display text-lg font-bold text-white">NUTRIX</span>
                <button onClick={() => setDrawerOpen(false)} className="p-1 text-nx-muted"><X className="w-5 h-5" /></button>
              </div>
              <nav className="space-y-1 flex-1 overflow-y-auto">
                {NAV_ITEMS.map(navLink)}
                {navLink({ href: '/perfil', label: 'Perfil & LGPD', icon: User })}
                {state.user.role === 'admin' && navLink({ href: '/admin', label: 'Painel Admin', icon: Shield })}
              </nav>
              <button onClick={logout} className="mt-4 flex items-center gap-2 px-3 py-2.5 text-sm text-[#f25555]">
                <LogOut className="w-4 h-4" /> Encerrar sessão
              </button>
            </div>
          </div>
        )}
      </div>
    </SessionContext.Provider>
  )
}
