'use client'

import React, { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  ArrowUpRight,
  ChefHat,
  Droplets,
  Flame,
  Footprints,
  Plus,
  ScanLine,
  Scale,
  Sparkles,
  Utensils,
} from 'lucide-react'
import { useSession } from '@/components/shell'
import { Badge, Button, Card, EmptyState, PageSkeleton, ProgressBar, RingProgress, StatCard, WarningBanner, useToast } from '@/components/ui'
import { CaloriesWeekChart, MacrosEvolutionChart, WeightEvolutionChart } from '@/components/charts'
import { apiFetch, formatDateBR, formatNum, todayLocalStr } from '@/lib/client/api'
import { OBJECTIVES } from '@/lib/nutrition/types'

export default function DashboardPage() {
  const { user, currentGoal, profile } = useSession()
  const { toast } = useToast()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [addingWater, setAddingWater] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/progress')
      setData(res)
    } catch (err: any) {
      toast(err.message || 'Erro ao carregar o painel.', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  async function quickWater(ml: number) {
    setAddingWater(true)
    try {
      await apiFetch('/api/water', { method: 'POST', body: JSON.stringify({ amountMl: ml, logDate: todayLocalStr() }) })
      toast(`+${ml} ml de água registrados.`, 'success')
      await load()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setAddingWater(false)
    }
  }

  if (loading || !data) return <PageSkeleton />

  const { kpis } = data
  const goal = data.currentGoal || currentGoal
  const waterTarget = goal?.water_ml || 2500
  const proteinTarget = Number(goal?.protein_g || 0)
  const carbsTarget = Number(goal?.carbs_g || 0)
  const fatTarget = Number(goal?.fat_g || 0)
  const kcalTarget = Number(goal?.calories_kcal || 0)
  const criticalWarnings = (goal?.breakdown?.warnings || []).filter((w: any) => w.severity === 'critical' || w.severity === 'warning')
  const objectiveLabel = OBJECTIVES.find((o) => o.value === (goal?.objective || profile?.objective))?.label || 'Manutenção'
  const remaining = kpis.caloriesRemainingToday
  const loggedDays = data.series14Days.slice(-7).filter((d: any) => d.logged).length

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-nx-dim mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#d6ff3f]" />
            <span>Visão geral de performance</span>
            <span className="text-white/20">·</span>
            <span className="text-nx-muted normal-case tracking-normal font-medium">{formatDateBR(todayLocalStr())}</span>
          </div>
          <h1 className="font-display text-[26px] sm:text-[34px] font-bold text-white leading-tight tracking-[-0.03em]">
            Olá, {user.name.split(' ')[0]}
            <span className="text-[#d6ff3f]">.</span>
          </h1>
          <p className="text-sm text-nx-muted mt-1.5">
            {profile?.sport ? `${profile.sport} · ` : ''}
            {kcalTarget ? `Meta diária de ${formatNum(kcalTarget)} kcal para ${objectiveLabel.toLowerCase()}` : 'Configure suas metas no perfil.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/plano?generate=1">
            <Button variant="secondary"><ChefHat className="w-4 h-4" /> Gerar dieta</Button>
          </Link>
          <Link href="/scanner">
            <Button variant="primary"><ScanLine className="w-4 h-4" /> Escanear refeição</Button>
          </Link>
        </div>
      </div>

      {criticalWarnings.length > 0 && <WarningBanner warnings={criticalWarnings.slice(0, 2)} />}

      {/* Resumo do dia (anel calórico) */}
      <Card className="p-5 sm:p-6 overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -left-16 w-72 h-72 rounded-full bg-[#d6ff3f]/[0.09] blur-3xl" />
        <div className="relative grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-6 sm:gap-8 items-center">
          <div className="flex justify-center sm:justify-start">
            <RingProgress value={kpis.caloriesConsumedToday} max={kcalTarget || 1} size={156} stroke={13}>
              <span className="font-mono-num text-[26px] font-semibold text-white leading-none tracking-tight">{formatNum(kpis.caloriesConsumedToday)}</span>
              <span className="text-[10px] uppercase tracking-[0.16em] text-nx-dim mt-1.5">de {formatNum(kcalTarget)} kcal</span>
            </RingProgress>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="nx-eyebrow">Resumo de hoje</span>
              <Badge tone="accent">{objectiveLabel}</Badge>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-white leading-snug">
              {kcalTarget === 0
                ? 'Defina sua meta calórica para acompanhar o dia.'
                : remaining >= 0
                  ? `Restam ${formatNum(remaining)} kcal para bater a meta.`
                  : `Você passou ${formatNum(Math.abs(remaining))} kcal da meta de hoje.`}
            </h2>
            <p className="text-sm text-nx-muted mt-1.5">
              {kpis.caloriesConsumedToday > 0
                ? `${formatNum(kpis.caloriesConsumedToday)} kcal registradas no diário · ${formatNum(kpis.proteinToday, 1)} g de proteína · ${formatNum(kpis.waterTodayMl / 1000, 2)} L de água`
                : 'Registre sua primeira refeição por foto, código de barras ou busca manual para começar o dia.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3 mt-5">
              {[
                { l: 'Proteína', v: kpis.proteinToday, m: proteinTarget, c: '#d6ff3f', unit: 'g' },
                { l: 'Carboidratos', v: kpis.carbsToday, m: carbsTarget, c: '#5ea9ff', unit: 'g' },
                { l: 'Gorduras', v: kpis.fatToday, m: fatTarget, c: '#f5b942', unit: 'g' },
              ].map((m) => (
                <div key={m.l}>
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="text-nx-muted font-medium">{m.l}</span>
                    <span className="font-mono-num text-white/90">{formatNum(m.v, 1)} / {formatNum(m.m)} {m.unit}</span>
                  </div>
                  <ProgressBar value={m.v} max={m.m || 100} color={m.c} />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 mt-5">
              <Link href="/diario">
                <Button variant="secondary" size="sm"><Utensils className="w-3.5 h-3.5" /> Abrir diário</Button>
              </Link>
              <Link href="/plano">
                <Button variant="ghost" size="sm"><ChefHat className="w-3.5 h-3.5" /> Ver plano alimentar</Button>
              </Link>
            </div>
          </div>
        </div>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          label="Peso atual"
          value={kpis.currentWeight != null ? formatNum(kpis.currentWeight, 1) : '—'}
          unit="kg"
          icon={Scale}
          sub={
            kpis.weightDelta != null ? (
              <span>
                {kpis.weightDelta > 0 ? '+' : ''}
                {formatNum(kpis.weightDelta, 1)} kg desde o início
                {kpis.targetWeight ? ` · Meta: ${formatNum(kpis.targetWeight, 1)} kg` : ''}
              </span>
            ) : (
              <span>Registre avaliações para ver evolução</span>
            )
          }
        />
        <StatCard
          label="Proteína hoje"
          value={formatNum(kpis.proteinToday, 1)}
          unit={proteinTarget ? `/ ${formatNum(proteinTarget)} g` : 'g'}
          icon={Activity}
          accent
          sub={
            <div className="space-y-2">
              <ProgressBar value={kpis.proteinToday} max={proteinTarget || 100} />
              <span>{proteinTarget ? `${Math.round((kpis.proteinToday / proteinTarget) * 100)}% da meta proteica` : 'Sem meta de proteína'}</span>
            </div>
          }
        />
        <Card className="p-4 sm:p-5 overflow-hidden">
          <div className="pointer-events-none absolute -top-16 -right-14 w-40 h-40 rounded-full bg-[#5ea9ff]/[0.09] blur-3xl" />
          <div className="relative flex items-center justify-between mb-3">
            <span className="text-[11px] uppercase tracking-[0.14em] text-nx-muted font-semibold">Hidratação hoje</span>
            <span className="w-8 h-8 rounded-xl flex items-center justify-center border bg-[#5ea9ff]/10 border-[#5ea9ff]/25 text-[#5ea9ff]">
              <Droplets className="w-4 h-4" />
            </span>
          </div>
          <div className="relative flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl sm:text-[30px] font-semibold text-white leading-none tracking-tight">{formatNum(kpis.waterTodayMl / 1000, 2)}</span>
            <span className="text-xs text-nx-muted font-medium">/ {formatNum(waterTarget / 1000, 1)} L</span>
          </div>
          <ProgressBar value={kpis.waterTodayMl} max={waterTarget} color="#5ea9ff" className="mt-3" />
          <div className="relative flex gap-2 mt-3.5">
            {[200, 350].map((ml) => (
              <button
                key={ml}
                onClick={() => quickWater(ml)}
                disabled={addingWater}
                className="flex-1 py-1.5 rounded-lg text-[11px] font-semibold bg-white/[0.05] hover:bg-[#5ea9ff]/15 text-nx-muted hover:text-white border border-white/[0.08] hover:border-[#5ea9ff]/30 transition-colors disabled:opacity-50"
              >
                +{ml} ml
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Macros detalhados */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mb-5">
          <h2 className="font-display text-base font-semibold text-white">Distribuição de macronutrientes hoje</h2>
          <span className="text-[11px] text-nx-dim">4 kcal/g proteína e carboidrato · 9 kcal/g gordura</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-nx-muted">Carboidratos</span>
              <span className="font-mono-num text-white">{formatNum(kpis.carbsToday, 1)} / {formatNum(carbsTarget)} g</span>
            </div>
            <ProgressBar value={kpis.carbsToday} max={carbsTarget || 100} color="#5ea9ff" className="h-2" />
            <p className="text-[11px] text-nx-dim mt-2">{formatNum(kpis.carbsToday * 4)} kcal provenientes de carboidratos</p>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-nx-muted">Gorduras</span>
              <span className="font-mono-num text-white">{formatNum(kpis.fatToday, 1)} / {formatNum(fatTarget)} g</span>
            </div>
            <ProgressBar value={kpis.fatToday} max={fatTarget || 100} color="#f5b942" className="h-2" />
            <p className="text-[11px] text-nx-dim mt-2">{formatNum(kpis.fatToday * 9)} kcal provenientes de gorduras</p>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-nx-muted">Fibras alimentares</span>
              <span className="font-mono-num text-white">{formatNum(kpis.fiberToday, 1)} / {goal?.fiber_g || 30} g</span>
            </div>
            <ProgressBar value={kpis.fiberToday} max={Number(goal?.fiber_g || 30)} color="#4ade80" className="h-2" />
            <p className="text-[11px] text-nx-dim mt-2">Meta de referência: 14 g por 1.000 kcal</p>
          </div>
        </div>
      </Card>

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Consumo calórico semanal</h3>
              <p className="text-xs text-nx-muted mt-0.5">Últimos 7 dias registrados no diário vs meta</p>
            </div>
            <Link href="/diario" className="shrink-0 text-xs font-medium text-[#d6ff3f] hover:text-white transition-colors flex items-center gap-0.5">
              Diário <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <CaloriesWeekChart data={data.series14Days.slice(-7)} goal={kcalTarget} />
        </Card>
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Evolução de macronutrientes</h3>
              <p className="text-xs text-nx-muted mt-0.5">Proteínas, carboidratos e gorduras (14 dias)</p>
            </div>
          </div>
          <MacrosEvolutionChart data={data.series14Days} />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <Card className="p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Evolução corporal</h3>
              <p className="text-xs text-nx-muted mt-0.5">Histórico real de peso aferido por você</p>
            </div>
            <Link href="/evolucao" className="shrink-0 text-xs font-medium text-[#d6ff3f] hover:text-white transition-colors flex items-center gap-0.5">
              Nova medição <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.weightHistory.length >= 2 ? (
            <WeightEvolutionChart data={data.weightHistory} target={kpis.targetWeight} />
          ) : (
            <div className="py-6">
              <EmptyState
                icon={Scale}
                title={data.weightHistory.length === 1 ? 'Apenas uma medição registrada até agora' : 'Sem histórico de peso suficiente para tendência'}
                description={
                  data.weightHistory.length === 1
                    ? `Último peso registrado: ${data.weightHistory[0].weight} kg em ${formatDateBR(data.weightHistory[0].date)}. Adicione medições nos próximos dias para visualizar a curva real de evolução.`
                    : 'Registre seu peso e circunferências periodicamente para acompanhar a evolução corporal sem dados inventados.'
                }
                action={<Link href="/evolucao"><Button size="sm" variant="primary"><Plus className="w-3.5 h-3.5" /> Registrar peso</Button></Link>}
              />
            </div>
          )}
        </Card>

        <Card className="p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Regularidade & Treinos</h3>
            <p className="text-xs text-nx-muted mt-0.5">Consistência nos últimos 7 dias</p>
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-nx-muted mb-1.5">
                <span>Dias com diário registrado</span>
                <span className="font-mono-num text-white">{loggedDays} / 7</span>
              </div>
              <ProgressBar value={loggedDays} max={7} />
            </div>
            <div>
              <div className="flex justify-between text-xs text-nx-muted mb-1.5">
                <span>Aderência média à meta calórica</span>
                <span className="font-mono-num text-white">{kpis.adherencePct}%</span>
              </div>
              <ProgressBar value={kpis.adherencePct} max={100} color="#4ade80" />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
                <Footprints className="w-4 h-4 text-[#d6ff3f] mb-2" />
                <div className="font-mono-num text-2xl font-semibold text-white leading-none">{kpis.workoutsThisWeek}</div>
                <div className="text-[11px] text-nx-muted mt-1.5 leading-snug">treinos nesta semana</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
                <Flame className="w-4 h-4 text-[#f5b942] mb-2" />
                <div className="font-mono-num text-2xl font-semibold text-white leading-none">{formatNum(kpis.avgCalories7d)}</div>
                <div className="text-[11px] text-nx-muted mt-1.5 leading-snug">kcal médios/dia registrado</div>
              </div>
            </div>
            {data.activePlan && (
              <Link href="/plano" className="block p-3.5 rounded-2xl border border-[#d6ff3f]/20 bg-[#d6ff3f]/[0.05] hover:bg-[#d6ff3f]/[0.09] transition-colors">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#d6ff3f] font-semibold">Plano ativo</span>
                  <Badge tone="accent">{data.activePlan.scope === 'weekly' ? 'Semanal' : 'Diário'}</Badge>
                </div>
                <p className="text-sm text-white font-medium mt-1.5 truncate">{data.activePlan.name}</p>
              </Link>
            )}
            <Link href="/assistente" className="block">
              <Button variant="outline" className="w-full text-xs"><Sparkles className="w-3.5 h-3.5 text-[#d6ff3f]" /> Perguntar ao assistente IA</Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  )
}
