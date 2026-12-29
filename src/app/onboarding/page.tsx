'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Check, Info, Lock, ShieldAlert, Sparkles } from 'lucide-react'
import { Button, Input, Select, Card, Badge, WarningBanner, Skeleton, useToast } from '@/components/ui'
import { NutrixLogo } from '@/components/brand'
import { apiFetch } from '@/lib/client/api'
import { calculateNutrition } from '@/lib/nutrition/engine'
import { ACTIVITY_LABELS } from '@/lib/nutrition/engine'
import { OBJECTIVES, MEAL_TYPES, HEALTH_CONDITION_OPTIONS, type AthleteInput, type Objective, type MealType } from '@/lib/nutrition/types'
import { kgToLb, lbToKg, cmToInches, inchesToCm } from '@/lib/nutrition/units'

const STEPS = [
  { n: 1, label: 'Dados pessoais' },
  { n: 2, label: 'Avaliação corporal' },
  { n: 3, label: 'Rotina esportiva' },
  { n: 4, label: 'Objetivo e refeições' },
  { n: 5, label: 'Restrições e dieta' },
  { n: 6, label: 'Saúde e metas' },
]

const SPORT_OPTIONS = ['Musculação', 'Corrida', 'Ciclismo', 'CrossFit / Funcional', 'Natação', 'Futebol', 'Basquete', 'Vôlei', 'Lutas / Artes marciais', 'Caminhada / Trekking', 'Yoga / Pilates', 'Triathlon', 'HIIT', 'Outra modalidade']
const TIME_OPTIONS = [
  { value: 'morning', label: 'Manhã' },
  { value: 'midday', label: 'Meio-dia' },
  { value: 'afternoon', label: 'Tarde' },
  { value: 'evening', label: 'Fim de tarde / noite' },
]
const ALLERGY_PRESETS = ['amendoim', 'leite', 'lactose', 'ovo', 'gluten', 'trigo', 'soja', 'peixe', 'frutos_do_mar', 'crustaceos', 'castanhas']

function toggleArray(arr: string[], val: string): string[] {
  return arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]
}

export default function OnboardingPage() {
  const router = useRouter()
  const { toast } = useToast()
  const [step, setStep] = useState(1)
  const [loadingInit, setLoadingInit] = useState(true)
  const [saving, setSaving] = useState(false)
  const [customSport, setCustomSport] = useState('')
  const [customAllergy, setCustomAllergy] = useState('')
  const [dislikedText, setDislikedText] = useState('')
  const [circ, setCirc] = useState<Record<string, number | ''>>({ waist: '', hip: '', chest: '', arm: '', neck: '', thigh: '', calf: '' })

  // Form state
  const [form, setForm] = useState<AthleteInput>({
    fullName: '',
    age: 28,
    sex: 'male',
    heightCm: 175,
    weightKg: 75,
    country: 'Brasil',
    unitSystem: 'metric',
    bodyFatPct: null,
    muscleMassKg: null,
    leanMassKg: null,
    sport: 'Musculação',
    weeklyWorkouts: 4,
    avgWorkoutDurationMin: 60,
    intensity: 'moderate',
    workoutTimes: ['evening'],
    experienceLevel: 'intermediate',
    nonExerciseActivity: 'light',
    climate: 'temperate',
    allergies: [],
    intolerances: [],
    preferences: [],
    religiousRestrictions: [],
    dislikedFoods: [],
    mealsPerDay: 4,
    desiredMeals: ['breakfast', 'lunch', 'afternoon_snack', 'dinner'],
    healthConditions: [],
    pregnant: false,
    eatingDisorderHistory: false,
    objective: 'hypertrophy',
    targetWeightKg: null,
    budgetLevel: 'medium',
  })
  const [lgpdConfirmed, setLgpdConfirmed] = useState(true)

  useEffect(() => {
    apiFetch('/api/auth/me').then((res) => {
      if (!res.authenticated) {
        router.replace('/')
        return
      }
      const p = res.profile
      if (p) {
        setForm((prev) => ({
          ...prev,
          fullName: p.fullName || res.user.name || prev.fullName,
          age: p.age || prev.age,
          sex: p.sex || prev.sex,
          heightCm: p.heightCm || prev.heightCm,
          weightKg: p.weightKg || prev.weightKg,
          country: p.country || prev.country,
          unitSystem: p.unitSystem || 'metric',
          bodyFatPct: p.bodyFatPct ?? null,
          muscleMassKg: p.muscleMassKg ?? null,
          leanMassKg: p.leanMassKg ?? null,
          sport: p.sport || prev.sport,
          weeklyWorkouts: p.weeklyWorkouts ?? prev.weeklyWorkouts,
          avgWorkoutDurationMin: p.avgWorkoutDurationMin ?? prev.avgWorkoutDurationMin,
          intensity: p.intensity || prev.intensity,
          workoutTimes: p.workoutTimes?.length ? p.workoutTimes : prev.workoutTimes,
          experienceLevel: p.experienceLevel || prev.experienceLevel,
          nonExerciseActivity: p.nonExerciseActivity || prev.nonExerciseActivity,
          climate: p.climate || 'temperate',
          allergies: p.allergies || [],
          intolerances: p.intolerances || [],
          preferences: p.preferences || [],
          religiousRestrictions: p.religiousRestrictions || [],
          dislikedFoods: p.dislikedFoods || [],
          mealsPerDay: p.mealsPerDay || 4,
          desiredMeals: p.desiredMeals?.length ? p.desiredMeals : prev.desiredMeals,
          healthConditions: p.healthConditions || [],
          pregnant: Boolean(p.pregnant),
          eatingDisorderHistory: Boolean(p.eatingDisorderHistory),
          objective: p.objective || prev.objective,
          targetWeightKg: p.targetWeightKg ?? null,
          budgetLevel: p.budgetLevel || 'medium',
        }))
        setDislikedText((p.dislikedFoods || []).join(', '))
        if (p.circumferences) {
          setCirc((prev) => ({ ...prev, ...p.circumferences }))
        }
      } else {
        setForm((prev) => ({ ...prev, fullName: res.user.name }))
      }
      setLoadingInit(false)
    }).catch(() => {
      router.replace('/')
    })
  }, [router])

  const liveNutrition = useMemo(() => {
    const age = Number(form.age) || 28
    const h = Number(form.heightCm) || 175
    const w = Number(form.weightKg) || 75
    if (age < 12 || age > 100 || h < 120 || h > 230 || w < 30) return null
    try {
      return calculateNutrition({ ...form, age, heightCm: h, weightKg: w, dislikedFoods: dislikedText.split(',').map((s) => s.trim()).filter(Boolean) })
    } catch {
      return null
    }
  }, [form, dislikedText])

  function validateStep(s: number): string | null {
    if (s === 1) {
      if (!form.fullName || form.fullName.trim().length < 2) return 'Informe seu nome.'
      if (!form.age || form.age < 12 || form.age > 100) return 'Idade válida deve estar entre 12 e 100 anos.'
      if (!form.heightCm || form.heightCm < 120 || form.heightCm > 230) return 'Altura deve estar entre 120 e 230 cm.'
      if (!form.weightKg || form.weightKg < 30 || form.weightKg > 350) return 'Peso deve estar entre 30 e 350 kg.'
    }
    if (s === 3) {
      const sport = form.sport === 'Outra modalidade' ? customSport : form.sport
      if (!sport) return 'Informe sua modalidade esportiva (ou descreva-a).'
    }
    return null
  }

  function next() {
    const err = validateStep(step)
    if (err) {
      toast(err, 'error')
      return
    }
    setStep((s) => Math.min(6, s + 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function finish() {
    if (!lgpdConfirmed) {
      toast('Confirme o consentimento de uso dos dados de saúde para continuar.', 'error')
      return
    }
    setSaving(true)
    try {
      const sport = form.sport === 'Outra modalidade' ? customSport || 'Treino funcional' : form.sport
      const cleanCirc: Record<string, number> = {}
      for (const [k, v] of Object.entries(circ)) {
        if (v !== '' && v !== null && Number(v) > 0) cleanCirc[k] = Number(v)
      }
      await apiFetch('/api/profile/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          sport,
          fullName: form.fullName,
          dislikedFoods: dislikedText.split(',').map((s) => s.trim()).filter(Boolean),
          circumferences: cleanCirc,
          lgpdConsent: true,
        }),
      })
      toast('Perfil configurado e metas científicas calculadas com sucesso!', 'success')
      router.push('/dashboard')
    } catch (err: any) {
      toast(err.message || 'Não foi possível salvar o perfil.', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loadingInit) {
    return (
      <div className="min-h-screen bg-[#060809] p-8 flex justify-center">
        <div className="w-full max-w-4xl space-y-4"><Skeleton className="h-16" /><Skeleton className="h-96" /></div>
      </div>
    )
  }

  const isImperial = form.unitSystem === 'imperial'

  return (
    <div className="min-h-screen pb-16">
      {/* Header */}
      <header className="border-b border-white/[0.06] nx-glass sticky top-0 z-30 pt-safe">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <NutrixLogo size={34} subtitle={null} />
            <span className="hidden sm:inline-flex items-center gap-2 text-xs text-nx-muted pl-3 border-l border-white/[0.08]">
              Configuração do atleta
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block w-28 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div className="h-full rounded-full bg-[linear-gradient(90deg,#e6ff7a,#c9ef35)] transition-all duration-500" style={{ width: `${(step / 6) * 100}%` }} />
            </div>
            <div className="text-xs text-nx-muted font-mono-num whitespace-nowrap">Etapa {step} de 6</div>
          </div>
        </div>
        <div className="max-w-5xl mx-auto px-4 sm:px-8 pb-4 pt-1">
          <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
            {STEPS.map((s) => {
              const done = s.n < step
              const current = s.n === step
              return (
                <button
                  key={s.n}
                  onClick={() => s.n < step && setStep(s.n)}
                  className={`text-left group min-w-0 ${done ? 'cursor-pointer' : 'cursor-default'}`}
                  aria-current={current ? 'step' : undefined}
                >
                  <div className={`h-1 rounded-full transition-all duration-300 ${done ? 'bg-[#d6ff3f]/70' : current ? 'bg-[#d6ff3f] shadow-[0_0_10px_rgba(214,255,63,0.6)]' : 'bg-white/[0.08]'}`} />
                  <div className={`mt-2 flex items-center gap-1.5 text-[10px] sm:text-xs truncate ${current ? 'text-white font-semibold' : done ? 'text-nx-muted' : 'text-nx-dim'}`}>
                    <span className={`hidden sm:inline-flex w-4 h-4 rounded-full items-center justify-center text-[9px] font-bold shrink-0 ${done ? 'bg-[#d6ff3f]/15 text-[#d6ff3f]' : current ? 'bg-[#d6ff3f] text-[#0a0c06]' : 'bg-white/[0.06] text-nx-dim'}`}>
                      {done ? <Check className="w-2.5 h-2.5" /> : s.n}
                    </span>
                    <span className="hidden md:inline truncate">{s.label}</span>
                    <span className="md:hidden">{s.n}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-8 mt-8">
        <Card className="p-5 sm:p-8 overflow-hidden">
          <div className="pointer-events-none absolute -top-24 -right-16 w-64 h-64 rounded-full bg-[#d6ff3f]/[0.06] blur-3xl" />
          {/* ETAPA 1 */}
          {step === 1 && (
            <div className="space-y-6 animate-slide-up">
              <div>
                <h2 className="font-display text-2xl font-semibold text-white">Dados pessoais</h2>
                <p className="text-sm text-nx-muted mt-1">Utilizados nas equações fisiológicas de metabolismo basal (TMB) e gasto energético.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="sm:col-span-2">
                  <label className="nx-label">Nome completo</label>
                  <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Seu nome completo" />
                </div>
                <div>
                  <label className="nx-label">Idade (anos)</label>
                  <Input type="number" min={12} max={100} value={form.age} onChange={(e) => setForm({ ...form, age: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="nx-label">Sexo biológico (para constantes das equações)</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, sex: 'male' })}
                      className={`py-2.5 rounded-xl border text-sm font-medium transition-all ${form.sex === 'male' ? 'bg-[#d4ff3f]/10 border-[#d4ff3f]/50 text-[#d4ff3f]' : 'border-nx-border text-nx-muted hover:text-white'}`}
                    >
                      Masculino
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, sex: 'female' })}
                      className={`py-2.5 rounded-xl border text-sm font-medium transition-all ${form.sex === 'female' ? 'bg-[#d4ff3f]/10 border-[#d4ff3f]/50 text-[#d4ff3f]' : 'border-nx-border text-nx-muted hover:text-white'}`}
                    >
                      Feminino
                    </button>
                  </div>
                  <p className="text-[11px] text-nx-dim mt-1.5">Mifflin-St Jeor usa constante +5 (homens) ou −161 (mulheres) conforme referência fisiológica original.</p>
                </div>
                <div>
                  <label className="nx-label">Altura {isImperial ? '(polegadas — ex: 70 = 5\'10")' : '(cm)'}</label>
                  <Input
                    type="number"
                    step="0.1"
                    value={isImperial ? Number(cmToInches(form.heightCm).toFixed(1)) : form.heightCm}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      setForm({ ...form, heightCm: isImperial ? Math.round(inchesToCm(v) * 10) / 10 : v })
                    }}
                  />
                  {isImperial && <p className="text-[11px] text-nx-dim mt-1">Equivale a {form.heightCm} cm</p>}
                </div>
                <div>
                  <label className="nx-label">Peso atual {isImperial ? '(lb)' : '(kg)'}</label>
                  <Input
                    type="number"
                    step="0.1"
                    value={isImperial ? Number(kgToLb(form.weightKg).toFixed(1)) : form.weightKg}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      setForm({ ...form, weightKg: isImperial ? Math.round(lbToKg(v) * 10) / 10 : v })
                    }}
                  />
                  {isImperial && <p className="text-[11px] text-nx-dim mt-1">Equivale a {form.weightKg} kg</p>}
                </div>
                <div>
                  <label className="nx-label">País</label>
                  <Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} placeholder="Brasil" />
                </div>
                <div>
                  <label className="nx-label">Unidade de medida</label>
                  <Select value={form.unitSystem} onChange={(e) => setForm({ ...form, unitSystem: e.target.value as any })}>
                    <option value="metric">Métrico (kg, cm)</option>
                    <option value="imperial">Imperial (lb, polegadas)</option>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 2 */}
          {step === 2 && (
            <div className="space-y-6 animate-slide-up">
              <div>
                <h2 className="font-display text-2xl font-semibold text-white">Avaliação corporal</h2>
                <p className="text-sm text-nx-muted mt-1">Campos opcionais. Deixe em branco o que você não sabe — nunca inventamos dados corporais.</p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#60a5fa]/[0.06] border border-[#60a5fa]/20 flex items-start gap-3 text-xs text-[#cfe2ff]">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#60a5fa]" />
                <p>
                  Se você informar o <strong>% de gordura</strong> (bioimpedância, dobraduras ou DXA), poderemos usar a equação de <strong>Cunningham</strong> (baseada na massa livre de gordura) e avaliar sua disponibilidade energética. Caso contrário, usamos Mifflin-St Jeor com segurança.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div>
                  <label className="nx-label">Percentual de gordura (%) — opcional</label>
                  <Input type="number" step="0.1" min={3} max={65} placeholder="Ex: 15.5 (deixe vazio se não sabe)" value={form.bodyFatPct ?? ''} onChange={(e) => setForm({ ...form, bodyFatPct: e.target.value === '' ? null : Number(e.target.value) })} />
                </div>
                <div>
                  <label className="nx-label">Massa muscular (kg) — opcional</label>
                  <Input type="number" step="0.1" placeholder="Informado por bioimpedância" value={form.muscleMassKg ?? ''} onChange={(e) => setForm({ ...form, muscleMassKg: e.target.value === '' ? null : Number(e.target.value) })} />
                </div>
                <div>
                  <label className="nx-label">Massa magra (kg) — opcional</label>
                  <Input type="number" step="0.1" placeholder="Calculada se % gordura for informado" value={form.leanMassKg ?? ''} onChange={(e) => setForm({ ...form, leanMassKg: e.target.value === '' ? null : Number(e.target.value) })} />
                </div>
              </div>

              <div className="pt-4 border-t border-nx-border">
                <h3 className="text-sm font-semibold text-white mb-1">Circunferências corporais (cm) — opcionais</h3>
                <p className="text-xs text-nx-muted mb-4">Úteis para acompanhar evolução e retenção muscular.</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { key: 'waist', label: 'Cintura' },
                    { key: 'hip', label: 'Quadril' },
                    { key: 'chest', label: 'Peitoral' },
                    { key: 'arm', label: 'Braço (relaxado)' },
                    { key: 'neck', label: 'Pescoço' },
                    { key: 'thigh', label: 'Coxa' },
                    { key: 'calf', label: 'Panturrilha' },
                  ].map((c) => (
                    <div key={c.key}>
                      <label className="nx-label">{c.label} (cm)</label>
                      <Input type="number" step="0.5" placeholder="—" value={circ[c.key]} onChange={(e) => setCirc({ ...circ, [c.key]: e.target.value === '' ? '' : Number(e.target.value) })} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 3 */}
          {step === 3 && (
            <div className="space-y-6 animate-slide-up">
              <div>
                <h2 className="font-display text-2xl font-semibold text-white">Perfil esportivo</h2>
                <p className="text-sm text-nx-muted mt-1">Define o gasto energético do exercício por METs e o posicionamento de carboidratos.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="nx-label">Modalidade esportiva principal</label>
                  <Select value={form.sport} onChange={(e) => setForm({ ...form, sport: e.target.value })}>
                    {SPORT_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                  {form.sport === 'Outra modalidade' && (
                    <Input className="mt-2" placeholder="Qual modalidade?" value={customSport} onChange={(e) => setCustomSport(e.target.value)} />
                  )}
                </div>
                <div>
                  <label className="nx-label">Experiência esportiva</label>
                  <Select value={form.experienceLevel} onChange={(e) => setForm({ ...form, experienceLevel: e.target.value as any })}>
                    <option value="beginner">Iniciante (menos de 1 ano)</option>
                    <option value="intermediate">Intermediário (1 a 3 anos)</option>
                    <option value="advanced">Avançado (3+ anos de treino consistente)</option>
                    <option value="elite">Atleta / alto rendimento</option>
                  </Select>
                </div>
                <div>
                  <label className="nx-label">Treinos por semana: <span className="text-[#d4ff3f] font-mono-num">{form.weeklyWorkouts}x</span></label>
                  <input type="range" min={0} max={14} value={form.weeklyWorkouts} onChange={(e) => setForm({ ...form, weeklyWorkouts: Number(e.target.value) })} className="w-full accent-[#d4ff3f]" />
                  <div className="flex justify-between text-[10px] text-nx-dim"><span>0</span><span>7</span><span>14</span></div>
                </div>
                <div>
                  <label className="nx-label">Duração média por treino (min)</label>
                  <Input type="number" min={5} max={360} value={form.avgWorkoutDurationMin} onChange={(e) => setForm({ ...form, avgWorkoutDurationMin: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="nx-label">Intensidade habitual</label>
                  <Select value={form.intensity} onChange={(e) => setForm({ ...form, intensity: e.target.value as any })}>
                    <option value="low">Baixa (leve, confortável)</option>
                    <option value="moderate">Moderada (esforço sustentado)</option>
                    <option value="high">Alta (carga/volume elevado)</option>
                    <option value="very_high">Muito alta (perto do limite)</option>
                  </Select>
                </div>
                <div>
                  <label className="nx-label">Clima predominante (hidratação)</label>
                  <Select value={form.climate} onChange={(e) => setForm({ ...form, climate: e.target.value as any })}>
                    <option value="temperate">Temperado / ameno</option>
                    <option value="hot">Quente</option>
                    <option value="humid_hot">Quente e úmido</option>
                  </Select>
                </div>
              </div>

              <div>
                <label className="nx-label">Horários habituais de treino</label>
                <div className="flex flex-wrap gap-2">
                  {TIME_OPTIONS.map((t) => {
                    const active = (form.workoutTimes || []).includes(t.value)
                    return (
                      <button
                        type="button"
                        key={t.value}
                        onClick={() => setForm({ ...form, workoutTimes: toggleArray(form.workoutTimes || [], t.value) })}
                        className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-all ${active ? 'bg-[#d4ff3f]/10 border-[#d4ff3f]/50 text-[#d4ff3f]' : 'border-nx-border text-nx-muted hover:text-white'}`}
                      >
                        {t.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <label className="nx-label">Nível de atividade física fora dos treinos (trabalho, deslocamentos)</label>
                <Select value={form.nonExerciseActivity} onChange={(e) => setForm({ ...form, nonExerciseActivity: e.target.value as any })}>
                  {Object.entries(ACTIVITY_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </Select>
                <p className="text-[11px] text-nx-dim mt-2">Importante: este fator representa sua vida fora do treino; o gasto dos treinos é somado separadamente em forma líquida, sem contar energia duas vezes.</p>
              </div>
            </div>
          )}

          {/* ETAPA 4 */}
          {step === 4 && (
            <div className="space-y-6 animate-slide-up">
              <div>
                <h2 className="font-display text-2xl font-semibold text-white">Objetivo e estrutura das refeições</h2>
                <p className="text-sm text-nx-muted mt-1">Cada objetivo possui uma estratégia nutricional própria baseada em evidências.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {OBJECTIVES.map((o) => {
                  const active = form.objective === o.value
                  return (
                    <button
                      type="button"
                      key={o.value}
                      onClick={() => setForm({ ...form, objective: o.value as Objective })}
                      className={`text-left p-4 rounded-xl border transition-all ${active ? 'border-[#d4ff3f]/60 bg-[#d4ff3f]/[0.06]' : 'border-nx-border bg-white/[0.015] hover:border-white/20'}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-sm font-semibold ${active ? 'text-[#d4ff3f]' : 'text-white'}`}>{o.label}</span>
                        {active && <Check className="w-4 h-4 text-[#d4ff3f]" />}
                      </div>
                      <p className="text-xs text-nx-muted mt-1.5 leading-relaxed">{o.description}</p>
                    </button>
                  )
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
                <div>
                  <label className="nx-label">Peso-alvo (kg) — opcional</label>
                  <Input type="number" step="0.1" placeholder="Ex: 72.5" value={form.targetWeightKg ?? ''} onChange={(e) => setForm({ ...form, targetWeightKg: e.target.value === '' ? null : Number(e.target.value) })} />
                </div>
                <div>
                  <label className="nx-label">Quantidade de refeições por dia</label>
                  <div className="flex gap-2">
                    {[2, 3, 4, 5, 6].map((n) => (
                      <button
                        type="button"
                        key={n}
                        onClick={() => {
                          const preset = MEAL_TYPES.slice(0, n).map((m) => m.value)
                          setForm({ ...form, mealsPerDay: n, desiredMeals: preset.length === n ? preset : preset })
                        }}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-mono-num font-semibold border ${form.mealsPerDay === n ? 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f]' : 'border-nx-border text-nx-muted'}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="nx-label">Escolha livremente quais refeições deseja no seu plano</label>
                <p className="text-xs text-nx-dim mb-3">Você não é obrigado a fazer todas as 8 refeições. Marque apenas as que fazem sentido na sua rotina.</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MEAL_TYPES.map((m) => {
                    const list = (form.desiredMeals || []) as string[]
                    const active = list.includes(m.value)
                    return (
                      <button
                        type="button"
                        key={m.value}
                        onClick={() => {
                          const nextList = active ? list.filter((x) => x !== m.value) : [...list, m.value]
                          // Manter ordem canônica
                          const ordered = MEAL_TYPES.map((mt) => mt.value).filter((v) => nextList.includes(v)) as MealType[]
                          setForm({ ...form, desiredMeals: ordered, mealsPerDay: Math.max(2, Math.min(6, ordered.length || form.mealsPerDay)) })
                        }}
                        className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between transition-all ${active ? 'border-[#d4ff3f]/50 bg-[#d4ff3f]/10 text-white' : 'border-nx-border text-nx-muted'}`}
                      >
                        <span>{m.label}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#d4ff3f]" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 5 */}
          {step === 5 && (
            <div className="space-y-6 animate-slide-up">
              <div>
                <h2 className="font-display text-2xl font-semibold text-white">Restrições, preferências e orçamento</h2>
                <p className="text-sm text-nx-muted mt-1">Alergias são tratadas como bloqueio absoluto no gerador de dietas e substituições.</p>
              </div>

              <div>
                <label className="nx-label">Alergias alimentares (selecione ou adicione)</label>
                <div className="flex flex-wrap gap-2 mb-3">
                  {ALLERGY_PRESETS.map((a) => {
                    const active = (form.allergies || []).includes(a)
                    return (
                      <button type="button" key={a} onClick={() => setForm({ ...form, allergies: toggleArray(form.allergies || [], a) })}
                        className={`px-3 py-1.5 rounded-lg text-xs capitalize border ${active ? 'bg-[#f25555]/15 border-[#f25555]/40 text-[#f25555]' : 'border-nx-border text-nx-muted'}`}>
                        {a}
                      </button>
                    )
                  })}
                </div>
                <div className="flex gap-2">
                  <Input placeholder="Outra alergia (ex: maracujá, ovo...)" value={customAllergy} onChange={(e) => setCustomAllergy(e.target.value)} />
                  <Button type="button" onClick={() => { if (customAllergy.trim()) { setForm({ ...form, allergies: [...(form.allergies || []), customAllergy.trim()] }); setCustomAllergy('') } }}>Adicionar</Button>
                </div>
                {(form.allergies || []).filter((a) => !ALLERGY_PRESETS.includes(a)).length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {(form.allergies || []).filter((a) => !ALLERGY_PRESETS.includes(a)).map((a, idx) => (
                      <span key={idx} className="nx-chip text-white">{a} <button type="button" onClick={() => setForm({ ...form, allergies: (form.allergies || []).filter((x) => x !== a) })}>×</button></span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="nx-label">Intolerâncias (ex: lactose, frutose, glúten não celíaco)</label>
                <Input placeholder="Separe por vírgula: lactose, frutose" defaultValue={(form.intolerances || []).join(', ')} onChange={(e) => setForm({ ...form, intolerances: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="nx-label">Preferência alimentar</label>
                  <Select
                    value={(form.preferences || [])[0] || ''}
                    onChange={(e) => setForm({ ...form, preferences: e.target.value ? [e.target.value] : [] })}
                  >
                    <option value="">Sem preferência restritiva (onívoro)</option>
                    <option value="vegetarian">Vegetariano (sem carnes/peixes)</option>
                    <option value="vegan">Vegano (sem produtos de origem animal)</option>
                    <option value="pescatarian">Pescetariano (peixes sim, carnes não)</option>
                  </Select>
                </div>
                <div>
                  <label className="nx-label">Restrição religiosa (quando informada)</label>
                  <Select
                    value={(form.religiousRestrictions || [])[0] || ''}
                    onChange={(e) => setForm({ ...form, religiousRestrictions: e.target.value ? [e.target.value] : [] })}
                  >
                    <option value="">Nenhuma</option>
                    <option value="halal">Halal</option>
                    <option value="kosher">Kosher (básico: sem suíno/crustáceos)</option>
                    <option value="no_pork">Não consumir carne suína</option>
                    <option value="no_beef">Não consumir carne bovina</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="nx-label">Alimentos que você não gosta de comer</label>
                  <Input placeholder="Ex: quiabo, beterraba, fígado (separe por vírgula)" value={dislikedText} onChange={(e) => setDislikedText(e.target.value)} />
                </div>
                <div>
                  <label className="nx-label">Nível de orçamento alimentar</label>
                  <Select value={form.budgetLevel} onChange={(e) => setForm({ ...form, budgetLevel: e.target.value as any })}>
                    <option value="low">Econômico (prioriza ovos, frango, arroz, feijão, frutas da estação)</option>
                    <option value="medium">Moderado (variedade equilibrada)</option>
                    <option value="high">Flexível (inclui salmão, cortes premium e castanhas)</option>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 6 */}
          {step === 6 && (
            <div className="space-y-6 animate-slide-up">
              <div>
                <h2 className="font-display text-2xl font-semibold text-white">Saúde, segurança e suas metas</h2>
                <p className="text-sm text-nx-muted mt-1">A triagem abaixo protege você contra prescrições inadequadas em situações clínicas.</p>
              </div>

              <div className="space-y-4 p-4 sm:p-5 rounded-xl border border-nx-border bg-white/[0.015]">
                <div>
                  <label className="nx-label">Possui alguma condição clínica diagnosticada?</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {HEALTH_CONDITION_OPTIONS.map((h) => {
                      const active = (form.healthConditions || []).includes(h.value)
                      return (
                        <label key={h.value} className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs ${active ? 'border-[#f5b942]/40 bg-[#f5b942]/[0.06] text-white' : 'border-nx-border text-nx-muted'}`}>
                          <input type="checkbox" checked={active} onChange={() => setForm({ ...form, healthConditions: toggleArray(form.healthConditions || [], h.value) })} className="accent-[#d4ff3f]" />
                          {h.label}
                        </label>
                      )
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {form.sex === 'female' && (
                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-nx-border text-xs text-nx-muted cursor-pointer">
                      <input type="checkbox" checked={Boolean(form.pregnant)} onChange={(e) => setForm({ ...form, pregnant: e.target.checked })} className="mt-0.5 accent-[#d4ff3f]" />
                      <span>Estou grávida ou em amamentação <span className="block text-nx-dim mt-0.5">Desativa prescrições automáticas de ganho/perda de peso.</span></span>
                    </label>
                  )}
                  <label className="flex items-start gap-2.5 p-3 rounded-lg border border-nx-border text-xs text-nx-muted cursor-pointer">
                    <input type="checkbox" checked={Boolean(form.eatingDisorderHistory)} onChange={(e) => setForm({ ...form, eatingDisorderHistory: e.target.checked })} className="mt-0.5 accent-[#d4ff3f]" />
                    <span className="flex items-center gap-1.5 font-medium text-white/90"><Lock className="w-3.5 h-3.5 text-nx-muted shrink-0" /> Histórico de transtorno alimentar</span>
                    <span className="block text-nx-muted mt-1">Anorexia, bulimia, compulsão alimentar.</span>
                    <span className="block text-nx-dim mt-0.5">Informação sigilosa. Ativa proteção contra restrição energética.</span>
                  </label>
                </div>
              </div>

              {liveNutrition ? (
                <div className="space-y-4">
                  <WarningBanner warnings={liveNutrition.warnings} />

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-xl bg-[#d4ff3f]/[0.07] border border-[#d4ff3f]/25">
                      <div className="text-[10px] uppercase tracking-wider text-nx-muted">Meta calórica</div>
                      <div className="font-mono-num text-2xl font-bold text-[#d4ff3f] mt-1">{liveNutrition.targetCalories}</div>
                      <div className="text-[11px] text-nx-muted">kcal / dia</div>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-nx-border">
                      <div className="text-[10px] uppercase tracking-wider text-nx-muted">Proteína</div>
                      <div className="font-mono-num text-2xl font-bold text-white mt-1">{liveNutrition.macros.protein.grams}g</div>
                      <div className="text-[11px] text-nx-muted">{liveNutrition.macros.protein.perKg.toFixed(2).replace('.', ',')} g/kg · {liveNutrition.macros.protein.pct}%</div>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-nx-border">
                      <div className="text-[10px] uppercase tracking-wider text-nx-muted">Carboidrato</div>
                      <div className="font-mono-num text-2xl font-bold text-white mt-1">{liveNutrition.macros.carbs.grams}g</div>
                      <div className="text-[11px] text-nx-muted">{liveNutrition.macros.carbs.perKg.toFixed(2).replace('.', ',')} g/kg · {liveNutrition.macros.carbs.pct}%</div>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-nx-border">
                      <div className="text-[10px] uppercase tracking-wider text-nx-muted">Gordura</div>
                      <div className="font-mono-num text-2xl font-bold text-white mt-1">{liveNutrition.macros.fat.grams}g</div>
                      <div className="text-[11px] text-nx-muted">{liveNutrition.macros.fat.perKg.toFixed(2).replace('.', ',')} g/kg · {liveNutrition.macros.fat.pct}%</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl border border-nx-border"><span className="text-nx-dim block">TMB ({liveNutrition.bmrMethod})</span><strong className="font-mono-num text-white text-base">{liveNutrition.bmr} kcal</strong></div>
                    <div className="p-3 rounded-xl border border-nx-border"><span className="text-nx-dim block">TDEE estimado</span><strong className="font-mono-num text-white text-base">{liveNutrition.tdee} kcal</strong></div>
                    <div className="p-3 rounded-xl border border-nx-border"><span className="text-nx-dim block">IMC</span><strong className="font-mono-num text-white text-base">{liveNutrition.bmi}</strong></div>
                    <div className="p-3 rounded-xl border border-nx-border"><span className="text-nx-dim block">Água / Fibras</span><strong className="font-mono-num text-white text-base">{(liveNutrition.waterDailyAvgMl / 1000).toFixed(1)} L · {liveNutrition.fiberG}g</strong></div>
                  </div>

                  <div className="p-4 rounded-xl bg-white/[0.02] border border-nx-border text-xs text-nx-muted space-y-2 leading-relaxed">
                    <p className="text-white font-medium flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5 text-[#d4ff3f]" /> Metodologia transparente</p>
                    <p><strong>Fórmula da TMB:</strong> {liveNutrition.bmrFormula}</p>
                    <p><strong>Método TDEE:</strong> {liveNutrition.tdeeMethod}</p>
                    <p>{liveNutrition.bmrExplanation}</p>
                    <p>IMC: {liveNutrition.bmiCategory}. {liveNutrition.bmiNote}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-nx-muted">Verifique os dados físicos informados para calcular a prévia.</p>
              )}

              <label className="flex items-start gap-2.5 text-xs text-nx-muted cursor-pointer p-3.5 rounded-xl border border-nx-border">
                <input type="checkbox" checked={lgpdConfirmed} onChange={(e) => setLgpdConfirmed(e.target.checked)} className="mt-0.5 accent-[#d4ff3f]" />
                <span className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#d4ff3f] shrink-0" />
                  Confirmo que as informações são verdadeiras e autorizo o tratamento desses dados para cálculo de metas nutricionais conforme a LGPD (você poderá exportá-los ou excluí-los a qualquer momento em Perfil).
                </span>
              </label>
            </div>
          )}

          {/* Navegação */}
          <div className="flex items-center justify-between pt-7 mt-7 border-t border-nx-border">
            <Button variant="ghost" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft className="w-4 h-4" /> Voltar
            </Button>
            <div className="flex items-center gap-2">
              {step === 2 && <Button variant="outline" onClick={next}>Pular por enquanto</Button>}
              {step < 6 ? (
                <Button variant="primary" onClick={next}>
                  Continuar <ArrowRight className="w-4 h-4" />
                </Button>
              ) : (
                <Button variant="primary" loading={saving} onClick={finish}>
                  Salvar perfil e entrar <Check className="w-4 h-4" />
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
