'use client'

import React, { Suspense, useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Activity, Droplets, Dumbbell, Plus, RefreshCw, Scale, Trash2 } from 'lucide-react'
import { useSession } from '@/components/shell'
import { Badge, Button, Card, Input, Modal, PageSkeleton, ProgressBar, Select, StatCard, Textarea, useToast } from '@/components/ui'
import { CircumferenceChart, WeightEvolutionChart } from '@/components/charts'
import { apiFetch, formatDateBR, formatNum, todayLocalStr } from '@/lib/client/api'
import { HEALTH_CONDITION_OPTIONS, OBJECTIVES } from '@/lib/nutrition/types'

type Tab = 'corpo' | 'hidratacao' | 'treinos'

function EvolutionInner() {
  const { toast } = useToast()
  const { refresh: refreshSession } = useSession()
  const searchParams = useSearchParams()
  const [tab, setTab] = useState<Tab>(() => {
    const t = searchParams.get('tab')
    return t === 'hidratacao' || t === 'treinos' ? t : 'corpo'
  })

  // Dados corporais
  const [progress, setProgress] = useState<any>(null)
  const [measurements, setMeasurements] = useState<any[]>([])
  const [goalHistory, setGoalHistory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [mForm, setMForm] = useState({ measuredAt: todayLocalStr(), weightKg: '', bodyFatPct: '', waist: '', chest: '', arm: '', hip: '', thigh: '', neck: '', calf: '', notes: '' })
  const [savingM, setSavingM] = useState(false)
  const [recalcObjective, setRecalcObjective] = useState('')
  const [recalculating, setRecalculating] = useState(false)

  // Água
  const [waterDate, setWaterDate] = useState(todayLocalStr())
  const [waterData, setWaterData] = useState<any>(null)
  const [customWater, setCustomWater] = useState('')

  // Treinos
  const [trainingData, setTrainingData] = useState<any>(null)
  const [tForm, setTForm] = useState({ sessionDate: todayLocalStr(), startTime: '', modality: 'Musculação', durationMin: 60, intensity: 'moderate', perceivedExertion: 7, notes: '' })
  const [savingT, setSavingT] = useState(false)

  const loadAll = useCallback(async () => {
    try {
      const [p, m, g] = await Promise.all([
        apiFetch('/api/progress'),
        apiFetch('/api/body-measurements'),
        apiFetch('/api/goals'),
      ])
      setProgress(p)
      setMeasurements(m.measurements || [])
      setGoalHistory(g.history || [])
      setRecalcObjective(p.profile?.objective || 'hypertrophy')
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  const loadWater = useCallback(async () => {
    try {
      const w = await apiFetch(`/api/water?date=${waterDate}`)
      setWaterData(w)
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }, [waterDate, toast])

  const loadTraining = useCallback(async () => {
    try {
      const t = await apiFetch('/api/training')
      setTrainingData(t)
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }, [toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  useEffect(() => {
    loadWater()
  }, [loadWater])

  useEffect(() => {
    loadTraining()
  }, [loadTraining])

  async function submitMeasurement(e: React.FormEvent) {
    e.preventDefault()
    setSavingM(true)
    try {
      const numOrNull = (v: string) => (v === '' ? null : Number(v))
      await apiFetch('/api/body-measurements', {
        method: 'POST',
        body: JSON.stringify({
          measuredAt: mForm.measuredAt,
          weightKg: numOrNull(mForm.weightKg),
          bodyFatPct: numOrNull(mForm.bodyFatPct),
          notes: mForm.notes,
          circumferences: {
            waist: numOrNull(mForm.waist),
            chest: numOrNull(mForm.chest),
            arm: numOrNull(mForm.arm),
            hip: numOrNull(mForm.hip),
            thigh: numOrNull(mForm.thigh),
            neck: numOrNull(mForm.neck),
            calf: numOrNull(mForm.calf),
          },
        }),
      })
      toast('Avaliação corporal registrada! Você pode recalcular suas metas com os dados atualizados.', 'success')
      setMForm({ ...mForm, weightKg: '', bodyFatPct: '', waist: '', chest: '', arm: '', hip: '', thigh: '', neck: '', calf: '', notes: '' })
      await loadAll()
      await refreshSession()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setSavingM(false)
    }
  }

  async function recalcGoals() {
    setRecalculating(true)
    try {
      await apiFetch('/api/goals', { method: 'POST', body: JSON.stringify({ objective: recalcObjective, reason: 'Recalculo com dados corporais atualizados' }) })
      toast('Novas metas calculadas! O histórico anterior foi preservado abaixo.', 'success')
      await loadAll()
      await refreshSession()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setRecalculating(false)
    }
  }

  async function addWater(amountMl: number) {
    if (!amountMl || amountMl <= 0) return
    try {
      await apiFetch('/api/water', { method: 'POST', body: JSON.stringify({ amountMl, logDate: waterDate }) })
      await loadWater()
      toast(`+${amountMl} ml de água adicionados.`, 'success')
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  async function submitTraining(e: React.FormEvent) {
    e.preventDefault()
    setSavingT(true)
    try {
      await apiFetch('/api/training', {
        method: 'POST',
        body: JSON.stringify({ ...tForm, durationMin: Number(tForm.durationMin) }),
      })
      toast('Treino registrado com sucesso!', 'success')
      setTForm({ ...tForm, notes: '' })
      await loadTraining()
      await loadAll()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setSavingT(false)
    }
  }

  if (loading || !progress) return <PageSkeleton />

  const { kpis, currentGoal } = progress
  const breakdown = currentGoal?.breakdown
  const waterPct = waterData?.targetMl ? Math.min(100, Math.round((waterData.totalMl / waterData.targetMl) * 100)) : 0

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Evolução, hidratação e treinos</h1>
        <p className="text-sm text-nx-muted mt-1">Acompanhe medidas reais, consumo hídrico contextual e consistência de treinamento.</p>
      </div>

      <div className="flex gap-1.5 p-1 rounded-xl bg-[#101012] border border-nx-border w-fit overflow-x-auto max-w-full">
        {[
          { id: 'corpo', label: 'Corpo e medidas', icon: Scale },
          { id: 'hidratacao', label: 'Hidratação', icon: Droplets },
          { id: 'treinos', label: 'Treinamentos', icon: Dumbbell },
        ].map((t) => {
          const Icon = t.icon
          return (
            <button key={t.id} onClick={() => setTab(t.id as Tab)} className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${tab === t.id ? 'bg-white text-[#080808]' : 'text-nx-muted hover:text-white'}`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'corpo' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Peso atual" value={kpis.currentWeight != null ? formatNum(kpis.currentWeight, 1) : '—'} unit="kg" />
            <StatCard label="Peso inicial registrado" value={kpis.initialWeight != null ? formatNum(kpis.initialWeight, 1) : '—'} unit="kg" />
            <StatCard label="Variação total" value={kpis.weightDelta != null ? `${kpis.weightDelta > 0 ? '+' : ''}${formatNum(kpis.weightDelta, 1)}` : '—'} unit="kg" accent={kpis.weightDelta !== null && kpis.weightDelta !== 0} />
            <StatCard label="Peso meta" value={kpis.targetWeight != null ? formatNum(kpis.targetWeight, 1) : '—'} unit="kg" sub={kpis.weightChangeNeeded != null ? `Faltam ${Math.abs(kpis.weightChangeNeeded)} kg` : undefined} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Form nova medição */}
            <Card className="p-5">
              <h3 className="font-display text-base font-semibold text-white mb-1">Nova avaliação corporal</h3>
              <p className="text-xs text-nx-muted mb-4">Preencha apenas o que realmente mediu.</p>
              <form onSubmit={submitMeasurement} className="space-y-3">
                <div>
                  <label className="nx-label">Data da medição</label>
                  <Input type="date" value={mForm.measuredAt} onChange={(e) => setMForm({ ...mForm, measuredAt: e.target.value })} required />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="nx-label">Peso (kg)</label><Input type="number" step="0.05" value={mForm.weightKg} onChange={(e) => setMForm({ ...mForm, weightKg: e.target.value })} placeholder="Ex: 78.4" /></div>
                  <div><label className="nx-label">% Gordura</label><Input type="number" step="0.1" value={mForm.bodyFatPct} onChange={(e) => setMForm({ ...mForm, bodyFatPct: e.target.value })} placeholder="Ex: 17.2" /></div>
                  <div><label className="nx-label">Cintura (cm)</label><Input type="number" step="0.5" value={mForm.waist} onChange={(e) => setMForm({ ...mForm, waist: e.target.value })} /></div>
                  <div><label className="nx-label">Peitoral (cm)</label><Input type="number" step="0.5" value={mForm.chest} onChange={(e) => setMForm({ ...mForm, chest: e.target.value })} /></div>
                  <div><label className="nx-label">Braço (cm)</label><Input type="number" step="0.5" value={mForm.arm} onChange={(e) => setMForm({ ...mForm, arm: e.target.value })} /></div>
                  <div><label className="nx-label">Quadril (cm)</label><Input type="number" step="0.5" value={mForm.hip} onChange={(e) => setMForm({ ...mForm, hip: e.target.value })} /></div>
                  <div><label className="nx-label">Coxa (cm)</label><Input type="number" step="0.5" value={mForm.thigh} onChange={(e) => setMForm({ ...mForm, thigh: e.target.value })} /></div>
                  <div><label className="nx-label">Pescoço (cm)</label><Input type="number" step="0.5" value={mForm.neck} onChange={(e) => setMForm({ ...mForm, neck: e.target.value })} /></div>
                </div>
                <div><label className="nx-label">Observações</label><Input value={mForm.notes} onChange={(e) => setMForm({ ...mForm, notes: e.target.value })} placeholder="Ex: jejum matinal, pós-treino..." /></div>
                <Button type="submit" variant="primary" className="w-full" loading={savingM}><Plus className="w-4 h-4" /> Salvar avaliação</Button>
              </form>
            </Card>

            {/* Gráficos */}
            <div className="lg:col-span-2 space-y-5">
              <Card className="p-5">
                <h3 className="font-display text-base font-semibold text-white mb-3">Curva de evolução de peso</h3>
                {progress.weightHistory.length >= 2 ? (
                  <WeightEvolutionChart data={progress.weightHistory} target={kpis.targetWeight} />
                ) : (
                  <div className="h-[220px] flex items-center justify-center text-center text-xs text-nx-muted p-6">
                    {progress.weightHistory.length === 1
                      ? `Peso inicial registrado: ${progress.weightHistory[0].weight} kg. Adicione outra medição em data diferente para desenhar a tendência real.`
                      : 'Registre seu peso ao lado para iniciar o gráfico de evolução real.'}
                  </div>
                )}
              </Card>
              <Card className="p-5">
                <h3 className="font-display text-base font-semibold text-white mb-3">Circunferências corporais</h3>
                {measurements.some((m) => m.waist_cm || m.chest_cm || m.arm_cm) ? (
                  <CircumferenceChart data={[...progress.circumferenceHistory].sort((a, b) => a.date.localeCompare(b.date))} />
                ) : (
                  <p className="text-xs text-nx-muted py-8 text-center">Nenhuma circunferência (cintura, peito, braço, coxa) registrada ainda.</p>
                )}
              </Card>
            </div>
          </div>

          {/* Metas e histórico */}
          <Card className="p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-white">Metas calculadas e histórico de alterações</h3>
                <p className="text-xs text-nx-muted mt-1">O motor recalcula as metas com o peso e % de gordura atuais e preserva todas as versões anteriores.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select className="w-auto" value={recalcObjective} onChange={(e) => setRecalcObjective(e.target.value)}>
                  {OBJECTIVES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
                <Button variant="primary" loading={recalculating} onClick={recalcGoals}><RefreshCw className="w-4 h-4" /> Recalcular metas</Button>
              </div>
            </div>

            {currentGoal && (
              <div className="p-4 rounded-xl bg-white/[0.02] border border-nx-border text-xs text-nx-muted grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><span className="text-nx-dim block">TMB / Método</span><strong className="text-white font-mono-num">{currentGoal.bmr_kcal} kcal</strong> ({currentGoal.method_bmr})</div>
                <div><span className="text-nx-dim block">TDEE / Método</span><strong className="text-white font-mono-num">{currentGoal.tdee_kcal} kcal</strong> · {currentGoal.method_tdee}</div>
                <div><span className="text-nx-dim block">Vigência atual</span><strong className="text-white font-mono-num">{formatDateBR(currentGoal.effective_from)}</strong> · {currentGoal.reason}</div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="text-nx-dim border-b border-nx-border"><th className="py-2.5 pr-3">Vigência</th><th className="py-2.5 pr-3">Objetivo</th><th className="py-2.5 pr-3">kcal</th><th className="py-2.5 pr-3">P / C / G</th><th className="py-2.5 pr-3">Método TMB</th><th className="py-2.5">Motivo</th></tr></thead>
                <tbody className="divide-y divide-[#17171a]">
                  {goalHistory.map((g) => (
                    <tr key={g.id} className="text-nx-muted">
                      <td className="py-2.5 pr-3 font-mono-num text-white">{formatDateBR(g.effective_from)} {g.is_current ? <Badge tone="accent" className="ml-1">Atual</Badge> : null}</td>
                      <td className="py-2.5 pr-3">{g.objective}</td>
                      <td className="py-2.5 pr-3 font-mono-num text-white">{formatNum(g.calories_kcal)}</td>
                      <td className="py-2.5 pr-3 font-mono-num">{formatNum(g.protein_g)}/{formatNum(g.carbs_g)}/{formatNum(g.fat_g)}</td>
                      <td className="py-2.5 pr-3">{g.method_bmr}</td>
                      <td className="py-2.5">{g.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Tabela de avaliações */}
          <Card className="p-5">
            <h3 className="font-display text-base font-semibold text-white mb-4">Histórico de avaliações registradas ({measurements.length})</h3>
            {measurements.length === 0 ? (
              <p className="text-xs text-nx-muted py-4">Nenhuma avaliação registrada.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead><tr className="text-nx-dim border-b border-nx-border"><th className="py-2.5 pr-3">Data</th><th className="py-2.5 pr-3">Peso</th><th className="py-2.5 pr-3">% Gord</th><th className="py-2.5 pr-3">Cintura</th><th className="py-2.5 pr-3">Braço</th><th className="py-2.5 pr-3">Peito</th><th className="py-2.5 pr-3">Notas</th><th className="py-2.5"></th></tr></thead>
                  <tbody className="divide-y divide-[#17171a]">
                    {measurements.map((m) => (
                      <tr key={m.id} className="text-nx-muted">
                        <td className="py-2.5 pr-3 text-white font-mono-num">{formatDateBR(m.measured_at)}</td>
                        <td className="py-2.5 pr-3 font-mono-num text-white">{m.weight_kg ? `${m.weight_kg} kg` : '—'}</td>
                        <td className="py-2.5 pr-3 font-mono-num">{m.body_fat_pct != null ? `${m.body_fat_pct}%` : '—'}</td>
                        <td className="py-2.5 pr-3 font-mono-num">{m.waist_cm ? `${m.waist_cm} cm` : '—'}</td>
                        <td className="py-2.5 pr-3 font-mono-num">{m.arm_cm ? `${m.arm_cm} cm` : '—'}</td>
                        <td className="py-2.5 pr-3 font-mono-num">{m.chest_cm ? `${m.chest_cm} cm` : '—'}</td>
                        <td className="py-2.5 pr-3 max-w-[180px] truncate">{m.notes || '—'}</td>
                        <td className="py-2.5">
                          <button onClick={async () => {
                            await apiFetch(`/api/body-measurements?id=${m.id}`, { method: 'DELETE' })
                            toast('Medição removida.', 'info')
                            loadAll()
                          }} className="p-1 text-nx-dim hover:text-[#f25555]"><Trash2 className="w-3.5 h-3.5" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'hidratacao' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="p-6 flex flex-col items-center text-center">
            <div className="w-full flex justify-between items-center mb-4">
              <h3 className="font-display text-sm font-semibold text-white">Hidratação diária</h3>
              <input type="date" value={waterDate} onChange={(e) => setWaterDate(e.target.value)} className="bg-[#121214] border border-nx-border rounded-lg px-2 py-1 text-xs text-white" />
            </div>

            {/* Anel SVG */}
            <div className="relative w-44 h-44 my-2">
              <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                <circle cx="80" cy="80" r="66" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="11" />
                <circle
                  cx="80" cy="80" r="66" fill="none" stroke="#60a5fa" strokeWidth="11" strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 66}`}
                  strokeDashoffset={`${2 * Math.PI * 66 * (1 - waterPct / 100)}`}
                  style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono-num text-3xl font-bold text-white">{waterData ? (waterData.totalMl / 1000).toFixed(2) : '0.00'}</span>
                <span className="text-xs text-nx-muted mt-1">de {waterData?.targetMl ? (waterData.targetMl / 1000).toFixed(2) : '—'} L</span>
                <span className="text-[11px] text-[#60a5fa] font-mono-num mt-1">{waterPct}%</span>
              </div>
            </div>

            <p className="text-xs text-nx-muted mt-4 mb-4">
              {waterData?.targetMl && waterData.totalMl >= waterData.targetMl
                ? 'Meta de hidratação alcançada!'
                : waterData?.targetMl
                  ? `Faltam aproximadamente ${formatNum(waterData.targetMl - waterData.totalMl)} ml para a meta.`
                  : 'Complete o perfil para calcular sua meta individual.'}
            </p>

            <div className="grid grid-cols-3 gap-2 w-full">
              {[150, 200, 250, 300, 350, 500].map((ml) => (
                <button key={ml} onClick={() => addWater(ml)} className="py-2.5 rounded-xl bg-[#60a5fa]/[0.08] hover:bg-[#60a5fa]/20 border border-[#60a5fa]/20 text-xs font-mono-num font-semibold text-[#93c5fd] transition-colors">
                  +{ml} ml
                </button>
              ))}
            </div>
            <div className="flex gap-2 w-full mt-3">
              <Input type="number" min={10} max={2000} placeholder="Valor livre (ml)" value={customWater} onChange={(e) => setCustomWater(e.target.value)} />
              <Button variant="secondary" onClick={() => { addWater(Number(customWater)); setCustomWater('') }}>OK</Button>
            </div>
          </Card>

          <div className="lg:col-span-2 space-y-5">
            <Card className="p-5">
              <h3 className="font-display text-base font-semibold text-white mb-2">Sua meta não é universal</h3>
              <p className="text-xs text-nx-muted leading-relaxed">
                Sua hidratação estimada considera seu peso corporal, clima ({progress.profile?.climate === 'hot' ? 'quente' : progress.profile?.climate === 'humid_hot' ? 'quente e úmido' : 'temperado'}) e volume/intensidade de treino. Indivíduos suam em taxas diferentes — monitore a cor da urina (amarelo-pálido indica boa hidratação) e ajuste nos dias mais quentes.
              </p>
              {breakdown && (
                <div className="grid grid-cols-3 gap-3 mt-4 text-center">
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border">
                    <div className="text-[10px] text-nx-muted uppercase">Dia de descanso</div>
                    <div className="font-mono-num text-lg font-semibold text-white mt-1">{formatNum(breakdown.waterRestDayMl)} ml</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border">
                    <div className="text-[10px] text-nx-muted uppercase">Média diária</div>
                    <div className="font-mono-num text-lg font-semibold text-white mt-1">{formatNum(breakdown.waterDailyAvgMl)} ml</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border">
                    <div className="text-[10px] text-nx-muted uppercase">Dia de treino</div>
                    <div className="font-mono-num text-lg font-semibold text-white mt-1">{formatNum(breakdown.waterTrainingDayMl)} ml</div>
                  </div>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h3 className="font-display text-base font-semibold text-white mb-4">Registros de horário neste dia ({waterData?.logs?.length || 0})</h3>
              {!waterData?.logs?.length ? (
                <p className="text-xs text-nx-muted py-4">Nenhum copo de água registrado nesta data.</p>
              ) : (
                <div className="divide-y divide-[#17171a]">
                  {waterData.logs.map((l: any) => (
                    <div key={l.id} className="py-3 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3">
                        <Droplets className="w-4 h-4 text-[#60a5fa]" />
                        <span className="font-mono-num text-white">{l.logged_at}</span>
                        <span className="text-nx-muted font-mono-num font-semibold">{l.amount_ml} ml</span>
                      </div>
                      <button onClick={async () => {
                        await apiFetch(`/api/water?id=${l.id}`, { method: 'DELETE' })
                        loadWater()
                        toast('Registro de água removido.', 'info')
                      }} className="p-1.5 text-nx-dim hover:text-[#f25555]"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === 'treinos' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="p-5">
            <h3 className="font-display text-base font-semibold text-white mb-1 flex items-center gap-2"><Dumbbell className="w-4 h-4 text-[#d4ff3f]" /> Registrar treino</h3>
            <p className="text-xs text-nx-muted mb-4">O gasto calórico exibido é uma estimativa MET baseada no seu peso, não uma medição direta.</p>
            <form onSubmit={submitTraining} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="nx-label">Data</label><Input type="date" value={tForm.sessionDate} onChange={(e) => setTForm({ ...tForm, sessionDate: e.target.value })} required /></div>
                <div><label className="nx-label">Horário</label><Input type="time" value={tForm.startTime} onChange={(e) => setTForm({ ...tForm, startTime: e.target.value })} /></div>
              </div>
              <div>
                <label className="nx-label">Modalidade</label>
                <Input value={tForm.modality} onChange={(e) => setTForm({ ...tForm, modality: e.target.value })} placeholder="Ex: Musculação, Corrida..." required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="nx-label">Duração (min)</label><Input type="number" min={1} max={600} value={tForm.durationMin} onChange={(e) => setTForm({ ...tForm, durationMin: Number(e.target.value) })} required /></div>
                <div>
                  <label className="nx-label">Intensidade</label>
                  <Select value={tForm.intensity} onChange={(e) => setTForm({ ...tForm, intensity: e.target.value })}>
                    <option value="low">Baixa</option>
                    <option value="moderate">Moderada</option>
                    <option value="high">Alta</option>
                    <option value="very_high">Muito alta</option>
                  </Select>
                </div>
              </div>
              <div>
                <label className="nx-label">Esforço percebido (PSE): <span className="text-[#d4ff3f] font-mono-num">{tForm.perceivedExertion}/10</span></label>
                <input type="range" min={0} max={10} value={tForm.perceivedExertion} onChange={(e) => setTForm({ ...tForm, perceivedExertion: Number(e.target.value) })} className="w-full accent-[#d4ff3f]" />
              </div>
              <div><label className="nx-label">Observações</label><Textarea value={tForm.notes} onChange={(e) => setTForm({ ...tForm, notes: e.target.value })} placeholder="Ex: treino de pernas, foco em agachamento..." /></div>
              <Button type="submit" variant="primary" className="w-full" loading={savingT}><Plus className="w-4 h-4" /> Salvar treino</Button>
            </form>
          </Card>

          <div className="lg:col-span-2 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard label="Treinos nesta semana" value={progress.kpis.workoutsThisWeek} unit="sessões" icon={Activity} accent />
              <StatCard label="Minutos na semana" value={formatNum(progress.kpis.trainingMinutesWeek)} unit="min" />
              <StatCard label="Frequência no perfil" value={progress.profile?.weeklyWorkouts ?? '—'} unit="/ semana" sub="Usada na meta do TDEE (evita dupla contagem)" />
            </div>

            <Card className="p-5">
              <h3 className="font-display text-base font-semibold text-white mb-1">Histórico de sessões de treino</h3>
              <p className="text-xs text-nx-muted mb-4">As sessões aqui registradas são para acompanhamento; suas metas já estimam o treino semanal do perfil.</p>
              {!trainingData?.sessions?.length ? (
                <p className="text-xs text-nx-muted py-6 text-center">Nenhum treino registrado ainda.</p>
              ) : (
                <div className="space-y-2.5">
                  {trainingData.sessions.map((s: any) => (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-white/[0.02] border border-nx-border">
                      <div>
                        <div className="text-sm font-semibold text-white">{s.modality} <Badge tone="neutral" className="ml-1">{s.intensity}</Badge></div>
                        <p className="text-xs text-nx-muted font-mono-num mt-1">
                          {formatDateBR(s.session_date)} {s.start_time ? `às ${s.start_time}` : ''} · {s.duration_min} min · PSE {s.perceived_exertion ?? '—'}/10 · ~{formatNum(s.calories_burned_est)} kcal (est.)
                        </p>
                        {s.notes && <p className="text-[11px] text-nx-dim mt-1 italic">{s.notes}</p>}
                      </div>
                      <button onClick={async () => {
                        await apiFetch(`/api/training?id=${s.id}`, { method: 'DELETE' })
                        loadTraining()
                        loadAll()
                        toast('Treino removido.', 'info')
                      }} className="p-2 text-nx-dim hover:text-[#f25555]"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      <Modal open={false} onClose={() => {}} title="">{null}</Modal>
      <div className="hidden">{HEALTH_CONDITION_OPTIONS.length}</div>
    </div>
  )
}

export default function EvolutionPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EvolutionInner />
    </Suspense>
  )
}
