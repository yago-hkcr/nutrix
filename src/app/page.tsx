'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ChefHat,
  Database,
  Download,
  Droplets,
  Eye,
  EyeOff,
  FileJson,
  FlaskConical,
  Lock,
  MessageSquare,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  TrendingUp,
  Utensils,
  X,
  Zap,
} from 'lucide-react'
import { Button, Input, Modal, RingProgress, useToast } from '@/components/ui'
import { NutrixLogo, NutrixMark } from '@/components/brand'
import { apiFetch } from '@/lib/client/api'

type AuthMode = 'login' | 'register'

const NAV_LINKS = [
  { href: '#recursos', label: 'Recursos' },
  { href: '#como-funciona', label: 'Como funciona' },
  { href: '#ciencia', label: 'Ciência' },
  { href: '#seguranca', label: 'Segurança' },
  { href: '#faq', label: 'FAQ' },
]

const FAQS = [
  {
    q: 'O NUTRIX é realmente gratuito?',
    a: 'Sim. Toda a plataforma foi construída para rodar com custo zero: banco de alimentos aberto (TACO, TBCA, USDA e Open Food Facts) e IA em camadas gratuitas (Google Gemini Free Tier, Groq ou Ollama local). Não há plano pago, cartão de crédito nem cobrança por uso.',
  },
  {
    q: 'Como funciona o Scanner de refeições por IA?',
    a: 'Você envia uma foto do prato (ou usa a câmera na hora). O modelo de visão identifica os componentes separadamente — arroz, feijão, carne, salada — e cada item é conciliado com o banco de alimentos oficial antes de entrar no diário. Você revisa e ajusta as porções antes de registrar.',
  },
  {
    q: 'De onde vêm os dados nutricionais?',
    a: 'O catálogo local combina a TACO 4ª edição (NEPA/UNICAMP), itens verificados da USDA FoodData Central e a TBCA (importação oficial em CSV pelo painel admin). Produtos industrializados são consultados na Open Food Facts por nome ou código de barras, com critério rígido anti-falso-positivo.',
  },
  {
    q: 'Os cálculos substituem uma consulta com nutricionista?',
    a: 'Não. O NUTRIX é uma ferramenta educacional e esportiva de precisão: aplica equações validadas (Mifflin-St Jeor, Cunningham, METs do ACSM) com proteções clínicas para menores, gestantes e sinais de risco. Para condições de saúde, procure um profissional habilitado.',
  },
  {
    q: 'Funciona bem no celular?',
    a: 'Sim. A interface é instalável como aplicativo (PWA), com navegação inferior, áreas seguras para notch e barra de gestos, câmera integrada e layout validado automaticamente em telas de 320 px a monitores widescreen.',
  },
  {
    q: 'Meus dados de saúde ficam privados?',
    a: 'Sim. Senhas usam hash scrypt com salt, sessões ficam em cookies HttpOnly e todas as consultas filtram pelo seu usuário no servidor. Você pode exportar todos os seus dados em JSON ou excluir permanentemente a conta e o histórico a qualquer momento (LGPD, Art. 18).',
  },
]

const TRUST_SOURCES = ['TACO 4ª ed.', 'TBCA · USP', 'USDA FoodData Central', 'Open Food Facts', 'Gemini · Groq · Ollama']

function BrandStars() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} width="12" height="12" viewBox="0 0 24 24" fill="#d6ff3f">
          <path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6L2.5 9.5l6.6-.8L12 2.5z" />
        </svg>
      ))}
    </span>
  )
}

export default function LandingPage() {
  const router = useRouter()
  const { toast } = useToast()
  const [mode, setMode] = useState<AuthMode>('register')
  const [authOpen, setAuthOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [lgpd, setLgpd] = useState(false)
  const [lgpdModal, setLgpdModal] = useState(false)
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [installEvt, setInstallEvt] = useState<any>(null)

  // Captura o convite nativo de instalação do PWA (Chrome/Edge/Samsung Internet no Android)
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstallEvt(e)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  async function installPwa() {
    if (!installEvt) {
      toast('Para instalar: abra o menu do navegador e toque em "Instalar app" ou "Adicionar à tela de início".', 'info')
      return
    }
    installEvt.prompt()
    const choice = await installEvt.userChoice?.catch(() => null)
    if (choice?.outcome === 'accepted') toast('NUTRIX instalado no seu celular.', 'success')
    setInstallEvt(null)
  }

  useEffect(() => {
    apiFetch('/api/auth/me')
      .then((res) => {
        if (res.authenticated) {
          router.replace(res.profile?.onboardingCompleted ? '/dashboard' : '/onboarding')
        } else {
          setChecking(false)
        }
      })
      .catch(() => setChecking(false))
  }, [router])

  const openAuth = useCallback((nextMode: AuthMode) => {
    setMode(nextMode)
    setError(null)
    setAuthOpen(true)
  }, [])

  useEffect(() => {
    if (!authOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lgpdModal) setAuthOpen(false)
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [authOpen, lgpdModal])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      if (mode === 'register') {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, lgpdConsent: lgpd }),
        })
        toast(res.isFirstAdmin ? 'Conta criada! Você é o administrador principal desta instalação.' : 'Conta criada com sucesso! Bem-vindo ao NUTRIX.', 'success')
        router.push('/onboarding')
      } else {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        })
        toast(`Bem-vindo de volta, ${res.user.name.split(' ')[0]}.`, 'success')
        const me = await apiFetch('/api/auth/me')
        router.push(me.profile?.onboardingCompleted ? '/dashboard' : '/onboarding')
      }
    } catch (err: any) {
      setError(err.message || 'Não foi possível autenticar.')
    } finally {
      setLoading(false)
    }
  }

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-5">
        <NutrixMark size={52} className="animate-pulse-glow" />
        <div className="w-5 h-5 border-2 border-[#d6ff3f] border-t-transparent rounded-full animate-spin" aria-label="Carregando" />
      </div>
    )
  }

  return (
    <div className="min-h-screen overflow-x-clip">
      {/* ================= NAVBAR ================= */}
      <header className="sticky top-0 z-40 nx-glass border-b border-white/[0.06] pt-safe">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <a href="#topo" className="inline-flex shrink-0" aria-label="NUTRIX — início">
            <NutrixLogo size={36} />
          </a>
          <nav className="hidden md:flex items-center gap-1" aria-label="Navegação principal">
            {NAV_LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="px-3.5 py-2 rounded-lg text-[13px] font-medium text-nx-muted hover:text-white hover:bg-white/[0.05] transition-colors"
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openAuth('login')}
              className="px-3 sm:px-4 py-2 rounded-xl text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              Entrar
            </button>
            <Button variant="primary" size="sm" className="!px-3.5 !py-2 !text-[13px]" onClick={() => openAuth('register')}>
              Criar conta
            </Button>
          </div>
        </div>
      </header>

      <main id="topo">
        {/* ================= HERO ================= */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 nx-grid-bg pointer-events-none" aria-hidden="true" />
          <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[860px] h-[520px] bg-[#d6ff3f]/[0.09] blur-[120px] rounded-full pointer-events-none" aria-hidden="true" />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 lg:pt-24 pb-16 sm:pb-24 grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-10 items-center">
            {/* Texto */}
            <div className="min-w-0 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#d6ff3f]/25 bg-[#d6ff3f]/[0.06] text-[#d6ff3f] text-xs font-medium">
                <span className="relative flex w-1.5 h-1.5">
                  <span className="absolute inline-flex w-full h-full rounded-full bg-[#d6ff3f] opacity-70 animate-ping" />
                  <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-[#d6ff3f]" />
                </span>
                Ciência + Visão Computacional + Dados Reais
              </div>

              <h1 className="font-display mt-6 text-[2.45rem] leading-[1.02] sm:text-6xl lg:text-[4.4rem] font-bold tracking-[-0.035em] text-white">
                Seu corpo.
                <br />
                <span className="nx-text-gradient">Sua performance.</span>
              </h1>

              <p className="mt-5 sm:mt-6 text-[15px] sm:text-lg text-nx-muted leading-relaxed max-w-xl mx-auto lg:mx-0">
                Nutrição esportiva de precisão com equações validadas, banco mundial de alimentos e reconhecimento inteligente de refeições — do primeiro cálculo ao último treino.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3">
                <Button variant="primary" size="lg" className="!py-3.5 !px-6 !text-[15px]" onClick={() => openAuth('register')}>
                  Criar minha conta grátis <ArrowRight className="w-4 h-4" />
                </Button>
                <Button variant="secondary" size="lg" className="!py-3.5 !px-6 !text-[15px]" onClick={() => openAuth('login')}>
                  Já tenho conta
                </Button>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-nx-muted">
                <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#d6ff3f]" /> Grátis para começar</span>
                <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#d6ff3f]" /> Sem cartão de crédito</span>
                <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#d6ff3f]" /> Conformidade LGPD</span>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-3 max-w-md mx-auto lg:mx-0">
                {[
                  { v: '320+', l: 'alimentos no catálogo' },
                  { v: '6', l: 'fontes de dados oficiais' },
                  { v: 'R$ 0', l: 'de custo em APIs' },
                ].map((s) => (
                  <div key={s.l} className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3 py-3.5 text-center lg:text-left">
                    <div className="font-display text-2xl sm:text-[26px] font-bold text-white leading-none">{s.v}</div>
                    <div className="text-[11px] text-nx-muted mt-1.5 leading-snug">{s.l}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Prévia do produto */}
            <div className="relative min-w-0 max-w-[560px] w-full mx-auto lg:mx-0">
              <div className="absolute -inset-6 bg-[#d6ff3f]/[0.07] blur-3xl rounded-[40px] pointer-events-none" aria-hidden="true" />
              <div className="relative rounded-[26px] border border-white/[0.1] bg-[#0b0e10]/95 shadow-[0_50px_120px_-30px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.03)_inset] overflow-hidden">
                {/* barra do app */}
                <div className="flex items-center justify-between px-4 sm:px-5 h-12 border-b border-white/[0.06] bg-white/[0.02]">
                  <div className="flex items-center gap-2.5">
                    <NutrixMark size={22} />
                    <span className="font-display text-[13px] font-bold text-white tracking-tight">NUTRIX</span>
                    <span className="hidden sm:inline text-[10px] uppercase tracking-[0.18em] text-nx-dim ml-1">Dashboard</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#ff5c5c]/70" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#f5b942]/70" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80]/70" />
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  {/* resumo calórico */}
                  <div className="flex items-center gap-4 sm:gap-5 rounded-2xl border border-white/[0.06] bg-gradient-to-br from-white/[0.045] to-transparent p-4">
                    <RingProgress value={2840} max={3498} size={104} stroke={10}>
                      <span className="font-mono-num text-lg font-semibold text-white leading-none">2.840</span>
                      <span className="text-[9px] text-nx-dim mt-1 whitespace-nowrap">de 3.498 kcal</span>
                    </RingProgress>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      {[
                        { l: 'Proteína', v: '148 / 164 g', pct: 90, c: '#d6ff3f' },
                        { l: 'Carboidratos', v: '312 / 535 g', pct: 58, c: '#5ea9ff' },
                        { l: 'Gorduras', v: '62 / 78 g', pct: 79, c: '#f5b942' },
                      ].map((m) => (
                        <div key={m.l}>
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="text-nx-muted">{m.l}</span>
                            <span className="font-mono-num text-white/90">{m.v}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${m.pct}%`, background: m.c, boxShadow: `0 0 10px ${m.c}55` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* mini gráfico semanal */}
                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-nx-muted">Consumo semanal</span>
                      <span className="text-[10px] text-nx-dim">vs meta</span>
                    </div>
                    <div className="flex items-end gap-2 h-[64px]">
                      {[62, 78, 55, 86, 70, 92, 80].map((h, i) => (
                        <div key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%`, background: i === 5 ? 'linear-gradient(180deg,#e6ff7a,#b8e02e)' : 'rgba(255,255,255,0.1)' }} />
                      ))}
                    </div>
                    <div className="flex justify-between mt-2 text-[9px] text-nx-dim font-mono-num">
                      {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}
                    </div>
                  </div>

                  {/* itens detectados */}
                  <div className="flex items-center gap-3 rounded-2xl border border-[#d6ff3f]/20 bg-[#d6ff3f]/[0.05] p-3.5">
                    <div className="w-9 h-9 rounded-xl bg-[#d6ff3f]/15 border border-[#d6ff3f]/25 flex items-center justify-center shrink-0">
                      <ScanLine className="w-4 h-4 text-[#d6ff3f]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-semibold text-white truncate">Prato detectado · 4 componentes</div>
                      <div className="text-[11px] text-nx-muted truncate">Arroz cozido · Feijão preto · Frango grelhado · Salada</div>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-[#d6ff3f]/15 text-[#d6ff3f] shrink-0">IA</span>
                  </div>
                </div>
              </div>

              {/* cartões flutuantes (apenas telas maiores, dentro dos limites do contêiner) */}
              <div className="hidden sm:flex absolute -bottom-8 -left-3 sm:-left-6 items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0e1316]/95 backdrop-blur-xl px-3.5 py-2.5 shadow-lift animate-float">
                <div className="w-8 h-8 rounded-xl bg-[#5ea9ff]/15 border border-[#5ea9ff]/25 flex items-center justify-center">
                  <Droplets className="w-4 h-4 text-[#5ea9ff]" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-white leading-none">Hidratação</div>
                  <div className="text-[10px] text-nx-muted mt-1">2,1 / 3,2 L hoje</div>
                </div>
              </div>
              <div className="hidden sm:flex absolute -top-5 -right-3 sm:-right-4 items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0e1316]/95 backdrop-blur-xl px-3.5 py-2.5 shadow-lift animate-float [animation-delay:1.4s]">
                <div className="w-8 h-8 rounded-xl bg-[#d6ff3f]/15 border border-[#d6ff3f]/25 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4 text-[#d6ff3f]" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-white leading-none">Plano semanal</div>
                  <div className="text-[10px] text-nx-muted mt-1">7 dias · dentro da meta</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= FAIXA DE CONFIANÇA ================= */}
        <section className="border-y border-white/[0.06] bg-white/[0.015]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs text-nx-muted">
              <BrandStars />
              <span>Construído sobre fontes e modelos abertos</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
              {TRUST_SOURCES.map((s) => (
                <span key={s} className="text-[13px] font-semibold tracking-tight text-white/45 hover:text-white/80 transition-colors whitespace-nowrap">
                  {s}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ================= RECURSOS (BENTO) ================= */}
        <section id="recursos" className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 scroll-mt-20">
          <div className="max-w-2xl">
            <span className="nx-eyebrow">Plataforma completa</span>
            <h2 className="font-display mt-4 text-3xl sm:text-[42px] font-bold text-white leading-[1.08] tracking-[-0.03em]">
              Tudo o que você precisa para comer com <span className="nx-text-gradient">precisão</span>.
            </h2>
            <p className="mt-4 text-[15px] sm:text-base text-nx-muted leading-relaxed">
              Sete módulos integrados que conversam entre si: o que você registra alimenta o plano, que alimenta o dashboard, que alimenta o assistente.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {/* Scanner IA — destaque */}
            <article className="nx-card p-6 sm:p-7 lg:col-span-2 overflow-hidden">
              <div className="absolute -top-24 -right-20 w-72 h-72 rounded-full bg-[#d6ff3f]/[0.09] blur-3xl pointer-events-none" />
              <div className="relative flex flex-col sm:flex-row gap-6">
                <div className="flex-1 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#d6ff3f]/10 border border-[#d6ff3f]/25 flex items-center justify-center mb-5">
                    <ScanLine className="w-5 h-5 text-[#d6ff3f]" />
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold text-white">Scanner de refeições por IA</h3>
                  <p className="mt-2.5 text-sm text-nx-muted leading-relaxed">
                    Fotografe o prato e deixe a visão computacional separar cada componente. O NUTRIX cruza o resultado com o banco oficial de alimentos, mostra o grau de confiança e deixa você ajustar as porções antes de registrar.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className="nx-chip">Câmera ao vivo</span>
                    <span className="nx-chip">Galeria múltipla</span>
                    <span className="nx-chip">Código de barras</span>
                    <span className="nx-chip">Busca manual</span>
                  </div>
                </div>
                <div className="w-full sm:w-[210px] shrink-0 rounded-2xl border border-white/[0.07] bg-[#0a0d0f] p-3.5 space-y-2.5 self-start">
                  {[
                    { n: 'Arroz cozido', g: '150 g', c: 'TACO', pct: 96 },
                    { n: 'Feijão preto', g: '100 g', c: 'TACO', pct: 94 },
                    { n: 'Frango grelhado', g: '120 g', c: 'USDA', pct: 91 },
                    { n: 'Salada', g: 'a ajustar', c: 'revisar', pct: 62 },
                  ].map((it) => (
                    <div key={it.n} className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="text-white/90 font-medium truncate">{it.n}</div>
                        <div className="text-nx-dim font-mono-num">{it.g}</div>
                      </div>
                      <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-semibold shrink-0 ${it.pct >= 80 ? 'bg-[#d6ff3f]/12 text-[#d6ff3f]' : 'bg-[#f5b942]/12 text-[#f5b942]'}`}>
                        {it.c} {it.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </article>

            {/* Motor científico */}
            <article className="nx-card p-6 sm:p-7">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center mb-5">
                <FlaskConical className="w-5 h-5 text-[#d6ff3f]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">Motor científico determinístico</h3>
              <p className="mt-2.5 text-sm text-nx-muted leading-relaxed">
                Nada de respostas inventadas: cada meta sai de equações publicadas e validadas.
              </p>
              <ul className="mt-4 space-y-2 text-[13px] text-nx-muted">
                {['Mifflin-St Jeor e Cunningham', 'TDEE com METs do ACSM', 'Proteção a menores, gestantes e RED-S'].map((t) => (
                  <li key={t} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-[#d6ff3f] shrink-0 mt-0.5" /> {t}
                  </li>
                ))}
              </ul>
            </article>

            {/* Banco de alimentos */}
            <article className="nx-card p-6 sm:p-7">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center mb-5">
                <Database className="w-5 h-5 text-[#d6ff3f]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">Banco mundial de alimentos</h3>
              <p className="mt-2.5 text-sm text-nx-muted leading-relaxed">
                TACO, TBCA, USDA e Open Food Facts em um catálogo único, com separação cru/cozido e porção real.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {['TACO', 'TBCA', 'USDA', 'OFF'].map((b) => (
                  <span key={b} className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07] text-[11px] font-mono-num text-white/80">{b}</span>
                ))}
              </div>
            </article>

            {/* Plano alimentar */}
            <article className="nx-card p-6 sm:p-7">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center mb-5">
                <ChefHat className="w-5 h-5 text-[#d6ff3f]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">Plano alimentar inteligente</h3>
              <p className="mt-2.5 text-sm text-nx-muted leading-relaxed">
                Dieta diária ou semanal gerada de acordo com objetivo, orçamento e alergias — com substituições equivalentes, lista de compras e receitas.
              </p>
            </article>

            {/* Assistente */}
            <article className="nx-card p-6 sm:p-7">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center mb-5">
                <MessageSquare className="w-5 h-5 text-[#d6ff3f]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">Assistente nutricional contextual</h3>
              <p className="mt-2.5 text-sm text-nx-muted leading-relaxed">
                Perguntas respondidas com os seus dados reais: proteína de hoje, calorias restantes, pré-treino, substituições e ajustes do plano.
              </p>
            </article>

            {/* Diário & evolução */}
            <article className="nx-card p-6 sm:p-7 md:col-span-2 overflow-hidden">
              <div className="absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#5ea9ff]/[0.08] blur-3xl pointer-events-none" />
              <div className="relative">
                <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center mb-5">
                  <Activity className="w-5 h-5 text-[#d6ff3f]" />
                </div>
                <h3 className="font-display text-lg sm:text-xl font-semibold text-white">Diário, dashboard e evolução — em um só lugar</h3>
                <p className="mt-2.5 text-sm text-nx-muted leading-relaxed max-w-xl">
                  Refeições, macros, água, treinos, medidas corporais e metas em gráficos claros. O progresso real, sem dados inventados.
                </p>
                <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { icon: Utensils, l: 'Diário completo' },
                    { icon: Droplets, l: 'Hidratação' },
                    { icon: TrendingUp, l: 'Evolução corporal' },
                    { icon: Zap, l: 'Treinos e METs' },
                  ].map((i) => (
                    <div key={i.l} className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5 text-[12px] text-white/85">
                      <i.icon className="w-4 h-4 text-[#d6ff3f] shrink-0" /> {i.l}
                    </div>
                  ))}
                </div>
              </div>
            </article>

            {/* Privacidade */}
            <article className="nx-card p-6 sm:p-7">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center mb-5">
                <ShieldCheck className="w-5 h-5 text-[#d6ff3f]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">Privacidade por padrão</h3>
              <p className="mt-2.5 text-sm text-nx-muted leading-relaxed">
                Dados de saúde tratados com rigor: isolamento por usuário no servidor, criptografia forte e direitos LGPD completos.
              </p>
            </article>
          </div>
        </section>

        {/* ================= COMO FUNCIONA ================= */}
        <section id="como-funciona" className="relative border-y border-white/[0.06] bg-white/[0.015] scroll-mt-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
            <div className="max-w-2xl">
              <span className="nx-eyebrow">Como funciona</span>
              <h2 className="font-display mt-4 text-3xl sm:text-[42px] font-bold text-white leading-[1.08] tracking-[-0.03em]">
                Do seu objetivo ao prato, em <span className="nx-text-gradient">três passos</span>.
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              {[
                {
                  n: '01',
                  icon: FlaskConical,
                  t: 'Conte seu objetivo',
                  d: 'Onboarding em 6 etapas com dados reais: corpo, rotina de treinos, objetivo, restrições e saúde. A prévia científica aparece na hora.',
                },
                {
                  n: '02',
                  icon: ChefHat,
                  t: 'Receba metas e plano',
                  d: 'TMB, TDEE e macros calculados com equações validadas. O gerador monta um plano diário ou semanal respeitando alergias e orçamento.',
                },
                {
                  n: '03',
                  icon: ScanLine,
                  t: 'Registre e evolua',
                  d: 'Foto, código de barras ou busca manual. Acompanhe calorias, proteína, água, treinos e medidas em gráficos que mostram a tendência real.',
                },
              ].map((s, i) => (
                <div key={s.n} className="relative nx-card p-6 sm:p-7">
                  <div className="flex items-center justify-between mb-6">
                    <span className="font-mono-num text-xs font-semibold tracking-[0.2em] text-[#d6ff3f]">{s.n}</span>
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-b from-white/[0.09] to-white/[0.02] border border-white/[0.09] flex items-center justify-center">
                      <s.icon className="w-5 h-5 text-white" />
                    </div>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white">{s.t}</h3>
                  <p className="mt-2.5 text-sm text-nx-muted leading-relaxed">{s.d}</p>
                  {i < 2 && (
                    <span className="hidden md:flex absolute top-1/2 -right-4 z-10 w-8 h-8 rounded-full items-center justify-center bg-[#0c1012] border border-white/[0.1] text-[#d6ff3f]" aria-hidden="true">
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================= CIÊNCIA ================= */}
        <section id="ciencia" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 scroll-mt-20">
          <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-10 lg:gap-14 items-center">
            <div className="min-w-0">
              <span className="nx-eyebrow">Método, não achismo</span>
              <h2 className="font-display mt-4 text-3xl sm:text-[42px] font-bold text-white leading-[1.08] tracking-[-0.03em]">
                Cada número tem fórmula, fonte e unidade.
              </h2>
              <p className="mt-4 text-[15px] text-nx-muted leading-relaxed">
                O motor nutricional do NUTRIX é independente de IA: um conjunto de equações determinísticas, coberto por testes automatizados, que explica de onde veio cada resultado — e avisa quando os dados não permitem prescrever com segurança.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {['Mifflin-St Jeor', 'Cunningham', 'METs · ACSM', 'RED-S / EA', '4 · 4 · 9 kcal/g', 'Densidade energética'].map((c) => (
                  <span key={c} className="px-3 py-1.5 rounded-full border border-white/[0.09] bg-white/[0.03] text-xs font-medium text-white/80">{c}</span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {[
                { v: '2', l: 'equações de TMB com seleção automática pelo % de gordura', accent: true },
                { v: '8', l: 'objetivos nutricionais com pisos calóricos e regras clínicas' },
                { v: '59', l: 'testes unitários no motor, no matching e na segurança' },
                { v: '4', l: 'bases de alimentos oficiais integradas e sincronizadas' },
              ].map((s) => (
                <div key={s.l} className={`nx-card p-5 sm:p-6 ${s.accent ? 'border-[#d6ff3f]/25' : ''}`}>
                  <div className={`font-display text-4xl sm:text-5xl font-bold leading-none ${s.accent ? 'text-[#d6ff3f]' : 'text-white'}`}>{s.v}</div>
                  <p className="mt-3 text-xs sm:text-[13px] text-nx-muted leading-relaxed">{s.l}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================= SEGURANÇA / LGPD ================= */}
        <section id="seguranca" className="relative border-y border-white/[0.06] bg-white/[0.015] scroll-mt-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
            <div className="min-w-0">
              <span className="nx-eyebrow">Segurança & LGPD</span>
              <h2 className="font-display mt-4 text-3xl sm:text-[42px] font-bold text-white leading-[1.08] tracking-[-0.03em]">
                Seus dados de saúde <span className="nx-text-gradient">são seus</span>.
              </h2>
              <p className="mt-4 text-[15px] text-nx-muted leading-relaxed">
                Tratamos informações sensíveis com o mesmo cuidado que você dedica ao treino: criptografia forte, isolamento total entre contas e controle nas suas mãos.
              </p>
              <ul className="mt-7 space-y-3.5">
                {[
                  { icon: Lock, t: 'Senhas com scrypt + salt', d: 'Hash resistente a força bruta e comparação em tempo constante.' },
                  { icon: ShieldCheck, t: 'Sessões HttpOnly com token em hash', d: 'Cookies inacessíveis a scripts, com expiração e renovação seguras.' },
                  { icon: FileJson, t: 'Exportação completa em JSON', d: 'Baixe perfil, medidas, diário, planos, treinos e água quando quiser.' },
                  { icon: Trash2, t: 'Exclusão permanente em um clique', d: 'Remove conta e histórico em cascata, com confirmação por senha.' },
                ].map((b) => (
                  <li key={b.t} className="flex items-start gap-3.5">
                    <span className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center shrink-0 mt-0.5">
                      <b.icon className="w-4 h-4 text-[#d6ff3f]" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-white">{b.t}</div>
                      <div className="text-[13px] text-nx-muted leading-relaxed mt-0.5">{b.d}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative min-w-0">
              <div className="absolute -inset-8 bg-[#d6ff3f]/[0.05] blur-3xl rounded-full pointer-events-none" aria-hidden="true" />
              <div className="relative nx-card p-6 sm:p-8">
                <div className="flex items-center gap-3 pb-5 border-b border-white/[0.07]">
                  <NutrixMark size={40} />
                  <div>
                    <div className="text-sm font-semibold text-white">Conta protegida</div>
                    <div className="text-xs text-nx-muted">Privacidade ativa por padrão</div>
                  </div>
                  <span className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#4ade80]/10 border border-[#4ade80]/25 text-[11px] font-medium text-[#5ce894]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80]" /> LGPD
                  </span>
                </div>
                <div className="pt-5 space-y-3">
                  {[
                    ['Isolamento por usuário no servidor', 'Ativo'],
                    ['Fotos de refeições privadas por conta', 'Ativo'],
                    ['Exportação de dados (Art. 18)', 'Disponível'],
                    ['Exclusão definitiva da conta', 'Disponível'],
                  ].map(([l, v]) => (
                    <div key={l} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] px-4 py-3">
                      <span className="text-[13px] text-white/85">{l}</span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#d6ff3f] shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {v}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= FAQ ================= */}
        <section id="faq" className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 scroll-mt-20">
          <div className="text-center">
            <span className="nx-eyebrow">Dúvidas frequentes</span>
            <h2 className="font-display mt-4 text-3xl sm:text-[42px] font-bold text-white leading-[1.08] tracking-[-0.03em]">
              Perguntas que todo mundo faz.
            </h2>
          </div>
          <div className="mt-10 space-y-3">
            {FAQS.map((f, i) => (
              <details key={f.q} className="group nx-card px-5 sm:px-6 py-4 sm:py-5 [&_summary::-webkit-details-marker]:hidden" open={i === 0}>
                <summary className="flex items-center justify-between gap-4 cursor-pointer list-none">
                  <span className="text-[15px] font-semibold text-white">{f.q}</span>
                  <span className="w-7 h-7 rounded-full border border-white/[0.1] bg-white/[0.04] flex items-center justify-center shrink-0 text-nx-muted group-open:text-[#d6ff3f] group-open:border-[#d6ff3f]/30 group-open:rotate-45 transition-all duration-200">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                  </span>
                </summary>
                <p className="mt-3.5 text-sm text-nx-muted leading-relaxed pr-8">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ================= APP PARA CELULAR ================= */}
        <section id="app" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 sm:pb-28 overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.05fr] gap-8 lg:gap-12 items-center">
            <div className="min-w-0 text-center lg:text-left">
              <span className="nx-eyebrow justify-center lg:justify-start">App para celular</span>
              <h2 className="font-display mt-4 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-white leading-[1.06] tracking-[-0.03em]">
                Leve o NUTRIX <span className="nx-text-gradient">no bolso.</span>
              </h2>
              <p className="mt-4 text-sm sm:text-base text-nx-muted leading-relaxed max-w-xl mx-auto lg:mx-0">
                Instale o aplicativo Android (APK) ou adicione à tela de início como app (PWA). Mesmo login, mesmos dados sincronizados no Turso — tela cheia, ícone próprio e abertura com a sua marca.
              </p>
              <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3">
                <a
                  href="https://github.com/yago-hkcr/nutrix/releases/latest/download/nutrix.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#ebff8c] via-[#d6ff3f] to-[#b4e22a] text-[#0a0c06] font-semibold text-[15px] shadow-[0_10px_30px_-10px_rgba(214,255,63,0.6)] hover:brightness-105 active:scale-[0.99] transition"
                >
                  <Download className="w-4 h-4" /> Baixar app Android (APK)
                </a>
                <Button variant="secondary" size="lg" className="!py-3.5 !px-6 !text-[15px]" onClick={installPwa}>
                  <Smartphone className="w-4 h-4" /> Instalar como app
                </Button>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-nx-muted">
                <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#d6ff3f]" /> Android 7.0 ou superior</span>
                <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#d6ff3f]" /> Grátis · ~11 MB</span>
                <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#d6ff3f]" /> Funciona também no iPhone via PWA</span>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-[380px] lg:max-w-[420px]">
              <div className="absolute -inset-8 bg-[#d6ff3f]/[0.08] blur-[70px] rounded-full pointer-events-none" aria-hidden="true" />
              <div className="relative rounded-[2.2rem] border border-white/[0.12] bg-[#0b0e10] p-2.5 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.9)]">
                <div className="rounded-[1.8rem] overflow-hidden border border-white/[0.06] bg-[#060809]">
                  <div className="flex items-center justify-between px-4 pt-3 pb-2 text-[10px] text-nx-dim font-mono-num">
                    <span>9:41</span>
                    <span className="w-16 h-4 rounded-full bg-black border border-white/[0.08]" />
                    <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[#d6ff3f]" /> 5G</span>
                  </div>
                  <div className="px-4 pb-4 pt-1">
                    <div className="flex items-center gap-2">
                      <NutrixMark size={26} />
                      <div className="min-w-0">
                        <div className="text-[11px] font-display font-bold text-white tracking-tight leading-none">NUTRIX</div>
                        <div className="text-[7px] uppercase tracking-[0.22em] text-[#d6ff3f] mt-1">Sports Nutrition</div>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                      <RingProgress value={1840} max={2554} size={84} stroke={8}>
                        <span className="font-mono-num text-sm font-semibold text-white leading-none">1.840</span>
                        <span className="text-[8px] text-nx-dim mt-0.5">de 2.554 kcal</span>
                      </RingProgress>
                      <div className="min-w-0 flex-1 space-y-2">
                        {[
                          { l: 'Proteína', v: '142 / 160 g', w: '88%' },
                          { l: 'Carboidratos', v: '210 / 280 g', w: '75%' },
                          { l: 'Gorduras', v: '54 / 70 g', w: '77%' },
                        ].map((m) => (
                          <div key={m.l}>
                            <div className="flex items-center justify-between text-[9px] text-nx-muted"><span>{m.l}</span><span className="font-mono-num text-white/80">{m.v}</span></div>
                            <div className="mt-1 h-1 rounded-full bg-white/[0.07] overflow-hidden"><div className="h-full rounded-full bg-[#d6ff3f]" style={{ width: m.w }} /></div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      {[
                        { icon: ScanLine, t: 'Scanner IA', s: 'Foto → macros' },
                        { icon: Utensils, t: 'Diário', s: 'Refeições do dia' },
                        { icon: ChefHat, t: 'Plano', s: 'Semana pronta' },
                        { icon: Database, t: 'Alimentos', s: '320+ itens' },
                      ].map((a) => (
                        <div key={a.t} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                          <a.icon className="w-4 h-4 text-[#d6ff3f]" />
                          <div className="mt-1.5 text-[11px] font-semibold text-white">{a.t}</div>
                          <div className="text-[9px] text-nx-dim">{a.s}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="border-t border-white/[0.06] px-4 py-2.5 flex items-center justify-around text-[9px] text-nx-dim">
                    <span className="text-[#d6ff3f]">Início</span><span>Diário</span><span className="w-8 h-8 -mt-5 rounded-full bg-[#d6ff3f] text-[#0a0c06] flex items-center justify-center shadow-[0_8px_20px_-6px_rgba(214,255,63,0.7)]"><ScanLine className="w-4 h-4" /></span><span>Plano</span><span>Perfil</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= CTA FINAL ================= */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 sm:pb-28">
          <div className="relative overflow-hidden rounded-[28px] border border-[#d6ff3f]/20 bg-gradient-to-br from-[#131a0a] via-[#0d1109] to-[#0a0d0b] px-6 sm:px-12 py-12 sm:py-16 text-center nx-noise">
            <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[320px] bg-[#d6ff3f]/[0.16] blur-[100px] rounded-full pointer-events-none" aria-hidden="true" />
            <div className="relative">
              <span className="nx-eyebrow justify-center">Comece agora</span>
              <h2 className="font-display mt-4 text-3xl sm:text-5xl font-bold text-white leading-[1.05] tracking-[-0.03em]">
                Seu corpo. Sua performance.
                <br />
                <span className="nx-text-gradient">Seu próximo nível.</span>
              </h2>
              <p className="mt-4 text-sm sm:text-base text-nx-muted max-w-xl mx-auto leading-relaxed">
                Crie sua conta gratuita, faça o onboarding em poucos minutos e receba suas metas calculadas na hora.
              </p>
              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                <Button variant="primary" size="lg" className="!py-3.5 !px-7 !text-[15px]" onClick={() => openAuth('register')}>
                  Criar conta gratuita <ArrowRight className="w-4 h-4" />
                </Button>
                <Button variant="outline" size="lg" className="!py-3.5 !px-7 !text-[15px]" onClick={() => openAuth('login')}>
                  Entrar na minha conta
                </Button>
              </div>
              <p className="mt-5 text-xs text-nx-dim">Sem cartão de crédito · Dados protegidos por LGPD · Funciona em celular e desktop</p>
            </div>
          </div>
        </section>
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="border-t border-white/[0.06] bg-[#050708]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="lg:col-span-2">
              <NutrixLogo size={36} />
              <p className="mt-4 text-sm text-nx-muted leading-relaxed max-w-sm">
                Plataforma inteligente de nutrição esportiva. Ciência determinística, dados abertos e IA gratuita — sem custo de API paga.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span className="nx-chip">Next.js 15</span>
                <span className="nx-chip">Turso / SQLite</span>
                <span className="nx-chip">PWA</span>
                <span className="nx-chip">App Android</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-nx-dim font-semibold mb-3">Plataforma</div>
              <ul className="space-y-2 text-sm text-nx-muted">
                <li><a href="#recursos" className="hover:text-white transition-colors">Recursos</a></li>
                <li><a href="#como-funciona" className="hover:text-white transition-colors">Como funciona</a></li>
                <li><a href="#ciencia" className="hover:text-white transition-colors">Base científica</a></li>
                <li><a href="#app" className="hover:text-white transition-colors">App para celular</a></li>
                <li><a href="https://github.com/yago-hkcr/nutrix/releases/latest/download/nutrix.apk" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">Baixar APK Android</a></li>
                <li><a href="#faq" className="hover:text-white transition-colors">Dúvidas frequentes</a></li>
              </ul>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-nx-dim font-semibold mb-3">Conta</div>
              <ul className="space-y-2 text-sm text-nx-muted">
                <li><button onClick={() => openAuth('register')} className="hover:text-white transition-colors">Criar conta gratuita</button></li>
                <li><button onClick={() => openAuth('login')} className="hover:text-white transition-colors">Entrar</button></li>
                <li><a href="#seguranca" className="hover:text-white transition-colors">Privacidade & LGPD</a></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <p className="text-xs text-nx-dim">© {new Date().getFullYear()} NUTRIX. Todos os direitos reservados.</p>
            <p className="text-[11px] text-nx-dim leading-relaxed max-w-2xl">
              Aviso legal: o NUTRIX fornece estimativas nutricionais e educacionais para fins esportivos. Não substitui diagnóstico médico nem prescrição de nutricionista.
            </p>
          </div>
        </div>
      </footer>

      {/* ================= MODAL DE AUTENTICAÇÃO ================= */}
      {authOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-md animate-fade-in"
          onMouseDown={(e) => e.target === e.currentTarget && setAuthOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={mode === 'login' ? 'Entrar no NUTRIX' : 'Criar conta no NUTRIX'}
        >
          <div className="relative w-full sm:max-w-[440px] bg-[#0b0f12] border border-white/[0.1] rounded-t-3xl sm:rounded-3xl shadow-[0_50px_120px_-24px_rgba(0,0,0,0.95)] max-h-[94vh] max-h-[94dvh] overflow-y-auto overscroll-contain animate-slide-up sm:animate-scale-in">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#d6ff3f]/50 to-transparent" />
            <div className="sm:hidden flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-white/15" />
            </div>
            <div className="p-5 sm:p-7 pb-[max(1.5rem,var(--nx-safe-bottom))]">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <NutrixMark size={38} />
                  <div className="min-w-0">
                    <h2 className="font-display text-lg sm:text-xl font-semibold text-white leading-tight">
                      {mode === 'login' ? 'Bem-vindo de volta' : 'Crie sua conta gratuita'}
                    </h2>
                    <p className="text-xs text-nx-muted mt-0.5">
                      {mode === 'login' ? 'Continue de onde parou.' : 'Sem cartão. Leva menos de um minuto.'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setAuthOpen(false)}
                  className="p-2 -mr-1 rounded-xl text-nx-muted hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
                  aria-label="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex p-1 rounded-xl bg-white/[0.035] border border-white/[0.07] mb-5">
                <button
                  type="button"
                  onClick={() => { setMode('register'); setError(null) }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${mode === 'register' ? 'bg-[#d6ff3f] text-[#0a0c06] shadow-glow-sm' : 'text-nx-muted hover:text-white'}`}
                >
                  Criar conta
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(null) }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${mode === 'login' ? 'bg-[#d6ff3f] text-[#0a0c06] shadow-glow-sm' : 'text-nx-muted hover:text-white'}`}
                >
                  Entrar
                </button>
              </div>

              <form onSubmit={submit} className="space-y-4">
                {mode === 'register' && (
                  <div>
                    <label className="nx-label" htmlFor="auth-name">Nome completo</label>
                    <Input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Seu nome" required minLength={2} autoComplete="name" />
                  </div>
                )}
                <div>
                  <label className="nx-label" htmlFor="auth-email">E-mail</label>
                  <Input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" required autoComplete="email" />
                </div>
                <div>
                  <label className="nx-label" htmlFor="auth-pass">
                    Senha {mode === 'register' && <span className="text-nx-dim font-normal">(mínimo 8 caracteres)</span>}
                  </label>
                  <div className="relative">
                    <Input
                      id="auth-pass"
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={8}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      className="pr-11"
                    />
                    <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-nx-muted hover:text-white" aria-label="Mostrar/ocultar senha">
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                  <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                    <input type="checkbox" checked={lgpd} onChange={(e) => setLgpd(e.target.checked)} className="mt-0.5 accent-[#d6ff3f] w-4 h-4 rounded" />
                    <span className="text-xs text-nx-muted leading-relaxed">
                      Li e aceito a{' '}
                      <button type="button" onClick={() => setLgpdModal(true)} className="text-white underline decoration-[#d6ff3f]/60 underline-offset-2 hover:text-[#d6ff3f]">
                        Política de Privacidade e Termos (LGPD)
                      </button>
                      . Meus dados de saúde serão usados exclusivamente para personalizar minha experiência.
                    </span>
                  </label>
                )}

                {error && (
                  <div className="p-3.5 rounded-xl bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 text-xs text-[#ffb4b4] leading-relaxed animate-fade-in">
                    {error}
                  </div>
                )}

                <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
                  {mode === 'login' ? 'Entrar no NUTRIX' : 'Começar gratuitamente'} <ArrowRight className="w-4 h-4" />
                </Button>
              </form>

              <div className="mt-5 flex items-center gap-2 justify-center text-[11px] text-nx-dim">
                <Sparkles className="w-3.5 h-3.5 text-nx-muted" />
                <span>{mode === 'register' ? 'O primeiro usuário cadastrado administra a plataforma.' : 'Acesso protegido por sessão HttpOnly.'}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={lgpdModal}
        onClose={() => setLgpdModal(false)}
        title="Privacidade e LGPD no NUTRIX"
        subtitle="Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018)"
      >
        <div className="space-y-3 text-xs text-nx-muted leading-relaxed">
          <p className="text-white font-medium">O que coletamos e por quê</p>
          <p>Dados cadastrais (nome, e-mail), dados fisiológicos e de saúde declarados voluntariamente por você (peso, altura, percentual de gordura, condições de saúde, alergias), registros alimentares, fotos de refeições enviadas por você e histórico de treinos. Finalidade exclusiva: calcular suas estimativas nutricionais e personalizar seus planos alimentares.</p>
          <p className="text-white font-medium mt-3">Segurança e isolamento</p>
          <p>Senhas protegidas com hash criptográfico scrypt + salt. Sessões em cookies HttpOnly com tokens armazenados apenas como hash no banco. Todas as consultas filtram rigorosamente seus próprios registros (isolamento por usuário verificado no servidor). Suas fotos só podem ser visualizadas pelo seu usuário autenticado.</p>
          <p className="text-white font-medium mt-3">Seus direitos (Art. 18 da LGPD)</p>
          <ul className="space-y-1.5">
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d6ff3f] shrink-0" /> Confirmar tratamento e acessar seus dados a qualquer momento</li>
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d6ff3f] shrink-0" /> Exportar todos os seus dados em formato aberto (JSON)</li>
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d6ff3f] shrink-0" /> Corrigir dados incompletos ou inexatos editando o perfil</li>
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d6ff3f] shrink-0" /> Revogar consentimento e excluir permanentemente a conta em Perfil → LGPD</li>
          </ul>
          <p className="text-nx-dim pt-2">Envio de imagens ao provedor de IA: quando você usa o Scanner por foto e possui uma chave gratuita de IA configurada, apenas as fotos que você escolher analisar são enviadas ao provedor escolhido (Google Gemini, Groq ou seu Ollama local) para reconhecimento.</p>
          <Button variant="primary" className="w-full mt-2" onClick={() => { setLgpd(true); setLgpdModal(false) }}>Li e concordo</Button>
        </div>
      </Modal>
    </div>
  )
}
