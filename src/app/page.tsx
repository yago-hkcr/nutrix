'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Activity, ArrowRight, Camera, Check, Eye, EyeOff, FlaskConical, ShieldCheck, Sparkles } from 'lucide-react'
import { Button, Input, Modal, useToast } from '@/components/ui'
import { apiFetch } from '@/lib/client/api'

export default function LandingPage() {
  const router = useRouter()
  const { toast } = useToast()
  const [mode, setMode] = useState<'login' | 'register'>('register')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [lgpd, setLgpd] = useState(false)
  const [lgpdModal, setLgpdModal] = useState(false)
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState<string | null>(null)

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

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#080808]">
      {/* Lado editorial / marca */}
      <div className="lg:w-[54%] flex flex-col justify-between p-6 sm:p-10 lg:p-14 border-b lg:border-b-0 lg:border-r border-nx-border relative overflow-hidden">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#d4ff3f] flex items-center justify-center">
            <span className="font-display font-bold text-[#080808] text-lg">N</span>
          </div>
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-white leading-none">NUTRIX</div>
            <div className="text-[10px] uppercase tracking-[0.22em] text-nx-muted mt-1">Sports Nutrition</div>
          </div>
        </div>

        <div className="my-12 lg:my-0 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#d4ff3f]/20 bg-[#d4ff3f]/[0.05] text-[#d4ff3f] text-xs font-medium mb-7">
            <span className="w-1.5 h-1.5 rounded-full bg-[#d4ff3f]" /> Ciência + Visão Computacional + Dados Reais
          </div>
          <h1 className="font-display text-4xl sm:text-6xl font-bold text-white leading-[1.03] tracking-tight">
            Your body.
            <br />
            <span className="text-[#d4ff3f]">Your performance.</span>
          </h1>
          <p className="mt-6 text-base sm:text-lg text-nx-muted leading-relaxed max-w-lg">
            Nutrição esportiva de precisão com equações validadas, banco mundial de alimentos (TACO, TBCA, USDA e Open Food Facts) e reconhecimento inteligente de refeições.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-10">
            <div className="p-4 rounded-xl border border-nx-border bg-white/[0.02]">
              <FlaskConical className="w-5 h-5 text-[#d4ff3f] mb-3" />
              <div className="text-sm font-semibold text-white">Ciência</div>
              <p className="text-xs text-nx-muted mt-1 leading-relaxed">Mifflin-St Jeor, Cunningham e METs do ACSM sem dupla contagem.</p>
            </div>
            <div className="p-4 rounded-xl border border-nx-border bg-white/[0.02]">
              <Camera className="w-5 h-5 text-[#d4ff3f] mb-3" />
              <div className="text-sm font-semibold text-white">Inteligência</div>
              <p className="text-xs text-nx-muted mt-1 leading-relaxed">Scanner visual por IA com separação de pratos compostos.</p>
            </div>
            <div className="p-4 rounded-xl border border-nx-border bg-white/[0.02]">
              <Activity className="w-5 h-5 text-[#d4ff3f] mb-3" />
              <div className="text-sm font-semibold text-white">Performance</div>
              <p className="text-xs text-nx-muted mt-1 leading-relaxed">Dietas personalizadas, substituições equivalentes e diário completo.</p>
            </div>
          </div>
        </div>

        <div className="text-xs text-nx-dim flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" /> Conformidade LGPD</span>
          <span>TACO · TBCA · USDA · Open Food Facts</span>
          <span className="hidden sm:inline">Zero custo de API paga</span>
        </div>
      </div>

      {/* Lado autenticação */}
      <div className="lg:w-[46%] flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="font-display text-2xl font-semibold text-white">{mode === 'login' ? 'Acesse sua conta' : 'Crie sua conta gratuita'}</h2>
            <p className="text-sm text-nx-muted mt-1.5">
              {mode === 'login' ? 'Continue acompanhando sua evolução.' : 'Sem cartão de crédito. O primeiro usuário cadastrado administra a plataforma.'}
            </p>
          </div>

          <div className="flex p-1 rounded-xl bg-[#111113] border border-nx-border mb-7">
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null) }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${mode === 'register' ? 'bg-white text-[#080808]' : 'text-nx-muted hover:text-white'}`}
            >
              Criar conta
            </button>
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null) }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${mode === 'login' ? 'bg-white text-[#080808]' : 'text-nx-muted hover:text-white'}`}
            >
              Entrar
            </button>
          </div>

          {checking ? (
            <div className="py-16 flex justify-center"><div className="w-6 h-6 border-2 border-[#d4ff3f] border-t-transparent rounded-full animate-spin" /></div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="nx-label">Nome completo</label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Seu nome" required minLength={2} autoComplete="name" />
                </div>
              )}
              <div>
                <label className="nx-label">E-mail</label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" required autoComplete="email" />
              </div>
              <div>
                <label className="nx-label">Senha {mode === 'register' && <span className="text-nx-dim font-normal">(mínimo 8 caracteres)</span>}</label>
                <div className="relative">
                  <Input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    minLength={8}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    className="pr-11"
                  />
                  <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2 text-nx-muted hover:text-white" aria-label="Mostrar/ocultar senha">
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input type="checkbox" checked={lgpd} onChange={(e) => setLgpd(e.target.checked)} className="mt-0.5 accent-[#d4ff3f] w-4 h-4 rounded" />
                  <span className="text-xs text-nx-muted leading-relaxed">
                    Li e aceito a{' '}
                    <button type="button" onClick={() => setLgpdModal(true)} className="text-white underline decoration-[#d4ff3f]/60 underline-offset-2 hover:text-[#d4ff3f]">
                      Política de Privacidade e Termos (LGPD)
                    </button>
                    . Meus dados de saúde serão usados exclusivamente para personalizar minha experiência.
                  </span>
                </label>
              )}

              {error && (
                <div className="p-3.5 rounded-xl bg-[#f25555]/10 border border-[#f25555]/30 text-xs text-[#ffb4b4] leading-relaxed animate-fade-in">
                  {error}
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" loading={loading || checking} className="w-full">
                {mode === 'login' ? 'Entrar no NUTRIX' : 'Começar gratuitamente'} <ArrowRight className="w-4 h-4" />
              </Button>
            </form>
          )}

          <div className="mt-8 pt-6 border-t border-nx-border text-[11px] text-nx-dim leading-relaxed flex items-start gap-2">
            <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-nx-muted" />
            <p>Aviso legal: o NUTRIX fornece estimativas nutricionais e educacionais para fins esportivos. Não substitui diagnóstico médico nem prescrição de nutricionista.</p>
          </div>
        </div>
      </div>

      <Modal open={lgpdModal} onClose={() => setLgpdModal(false)} title="Privacidade e LGPD no NUTRIX" subtitle="Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018)">
        <div className="space-y-3 text-xs text-nx-muted leading-relaxed">
          <p className="text-white font-medium">O que coletamos e por quê</p>
          <p>Dados cadastrais (nome, e-mail), dados fisiológicos e de saúde declarados voluntariamente por você (peso, altura, percentual de gordura, condições de saúde, alergias), registros alimentares, fotos de refeições enviadas por você e histórico de treinos. Finalidade exclusiva: calcular suas estimativas nutricionais e personalizar seus planos alimentares.</p>
          <p className="text-white font-medium mt-3">Segurança e isolamento</p>
          <p>Senhas protegidas com hash criptográfico scrypt + salt. Sessões em cookies HttpOnly com tokens armazenados apenas como hash no banco. Todas as consultas filtram rigorosamente seus próprios registros (isolamento por usuário verificado no servidor). Suas fotos só podem ser visualizadas pelo seu usuário autenticado.</p>
          <p className="text-white font-medium mt-3">Seus direitos (Art. 18 da LGPD)</p>
          <ul className="space-y-1.5">
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d4ff3f] shrink-0" /> Confirmar tratamento e acessar seus dados a qualquer momento</li>
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d4ff3f] shrink-0" /> Exportar todos os seus dados em formato aberto (JSON)</li>
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d4ff3f] shrink-0" /> Corrigir dados incompletos ou inexatos editando o perfil</li>
            <li className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#d4ff3f] shrink-0" /> Revogar consentimento e excluir permanentemente a conta em Perfil → LGPD</li>
          </ul>
          <p className="text-nx-dim pt-2">Envio de imagens ao provedor de IA: quando você usa o Scanner por foto e possui uma chave gratuita de IA configurada, apenas as fotos que você escolher analisar são enviadas ao provedor escolhido (Google Gemini, Groq ou seu Ollama local) para reconhecimento.</p>
          <Button variant="primary" className="w-full mt-2" onClick={() => { setLgpd(true); setLgpdModal(false) }}>Li e concordo</Button>
        </div>
      </Modal>
    </div>
  )
}
