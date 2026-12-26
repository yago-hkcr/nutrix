'use client'

import React, { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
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
import { Badge, Button, Card, EmptyState, PageSkeleton, ProgressBar, StatCard, WarningBanner, useToast } from '@/components/ui'
import { CaloriesWeekChart, MacrosEvolutionChart, WeightEvolutionChart } from '@/components/charts'
import { apiFetch, formatDateBR, formatNum, todayLocalStr } from '@/lib/client/api'
import { OBJECTIVES } from '@/lib/nutrition/types'

export default function DashboardPage() {
  const { user, currentGoal, profile } = useSession()
  const router = useRouter()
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

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-nx-muted mb-1">
            <span>Visão geral de performance</span>
            <span className="text-nx-dim">·</span>
            <span>{formatDateBR(todayLocalStr())}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Olá, {user.name.split(' ')[0]}</h1>
          <p className="text-sm text-nx-muted mt-1">
            {profile?.sport ? `${profile.sport} · ` : ''}
            {kcalTarget
              ? `Meta diária: ${formatNum(kcalTarget)} kcal (${OBJECTIVES.find((o) => o.value === (goal?.objective || profile?.objective))?.label || 'Manutenção'})`
              : 'Configure suas metas no perfil.'}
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

      {criticalWarnings.length > 0 && (
        <WarningBanner warnings={criticalWarnings.slice(0, 2)} />
      )}

      {/* KPIs principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
          label="Calorias hoje"
          value={formatNum(kpis.caloriesConsumedToday)}
          unit={kcalTarget ? `/ ${formatNum(kcalTarget)} kcal` : 'kcal'}
          icon={Flame}
          accent
          sub={
            kpis.caloriesRemainingToday != null ? (
              <span>
                {kpis.caloriesRemainingToday >= 0
                  ? `Restam ${formatNum(kpis.caloriesRemainingToday)} kcal hoje`
                  : `${formatNum(Math.abs(kpis.caloriesRemainingToday))} kcal acima da meta`}
              </span>
            ) : (
              'Sem meta calculada'
            )
          }
        />
        <StatCard
          label="Proteína hoje"
          value={formatNum(kpis.proteinToday, 1)}
          unit={proteinTarget ? `/ ${formatNum(proteinTarget)} g` : 'g'}
          icon={Activity}
          sub={
            <div className="space-y-1.5">
              <ProgressBar value={kpis.proteinToday} max={proteinTarget || 100} />
              <span>{proteinTarget ? `${Math.round((kpis.proteinToday / proteinTarget) * 100)}% da meta proteica` : ''}</span>
            </div>
          }
        />
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] uppercase tracking-[0.12em] text-nx-muted font-medium">Hidratação hoje</span>
            <Droplets className="w-4 h-4 text-[#60a5fa]" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl sm:text-[28px] font-semibold text-white leading-none">{formatNum(kpis.waterTodayMl / 1000, 2)}</span>
            <span className="text-xs text-nx-muted">/ {formatNum(waterTarget / 1000, 1)} L</span>
          </div>
          <ProgressBar value={kpis.waterTodayMl} max={waterTarget} color="#60a5fa" className="mt-2.5" />
          <div className="flex gap-1.5 mt-3">
            {[200, 350].map((ml) => (
              <button
                key={ml}
                onClick={() => quickWater(ml)}
                disabled={addingWater}
                className="flex-1 py-1 rounded-lg text-[11px] font-medium bg-white/[0.05] hover:bg-[#60a5fa]/15 text-nx-muted hover:text-white border border-nx-border transition-colors"
              >
                +{ml} ml
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Macros detalhados */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-sm font-semibold text-white uppercase tracking-wider">Distribuição de macronutrientes hoje</h2>
          <span className="text-[11px] text-nx-dim">4 kcal/g proteína e carboidrato · 9 kcal/g gordura</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-nx-muted">Carboidratos</span>
              <span className="font-mono-num text-white">{formatNum(kpis.carbsToday, 1)} / {formatNum(carbsTarget)} g</span>
            </div>
            <ProgressBar value={kpis.carbsToday} max={carbsTarget || 100} color="#60a5fa" className="h-2" />
            <p className="text-[11px] text-nx-dim mt-1.5">{formatNum(kpis.carbsToday * 4)} kcal provenientes de carboidratos</p>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-nx-muted">Gorduras</span>
              <span className="font-mono-num text-white">{formatNum(kpis.fatToday, 1)} / {formatNum(fatTarget)} g</span>
            </div>
            <ProgressBar value={kpis.fatToday} max={fatTarget || 100} color="#f5b942" className="h-2" />
            <p className="text-[11px] text-nx-dim mt-1.5">{formatNum(kpis.fatToday * 9)} kcal provenientes de gorduras</p>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-nx-muted">Fibras alimentares</span>
              <span className="font-mono-num text-white">{formatNum(kpis.fiberToday, 1)} / {goal?.fiber_g || 30} g</span>
            </div>
            <ProgressBar value={kpis.fiberToday} max={Number(goal?.fiber_g || 30)} color="#4ade80" className="h-2" />
            <p className="text-[11px] text-nx-dim mt-1.5">Meta de referência: 14 g por 1.000 kcal</p>
          </div>
        </div>
      </Card>

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Consumo calórico semanal</h3>
              <p className="text-xs text-nx-muted">Últimos 7 dias registrados no diário vs meta</p>
            </div>
            <Link href="/diario" className="text-xs text-[#d4ff3f] hover:underline flex items-center gap-0.5">Diário <ArrowUpRight className="w-3.5 h-3.5" /></Link>
          </div>
          <CaloriesWeekChart data={data.series14Days.slice(-7)} goal={kcalTarget} />
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Evolução de macronutrientes</h3>
              <p className="text-xs text-nx-muted">Proteínas, carboidratos e gorduras (14 dias)</p>
            </div>
          </div>
          <MacrosEvolutionChart data={data.series14Days} />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Evolução corporal</h3>
              <p className="text-xs text-nx-muted">Histórico real de peso aferido por você</p>
            </div>
            <Link href="/evolucao" className="text-xs text-[#d4ff3f] hover:underline flex items-center gap-0.5">Nova medição <ArrowUpRight className="w-3.5 h-3.5" /></Link>
          </div>
          {data.weightHistory.length >= 2 ? (
            <WeightEvolutionChart data={data.weightHistory} target={kpis.targetWeight} />
          ) : (
            <div className="py-8">
              <EmptyState
                icon={Scale}
                title={data.weightHistory.length === 1 ? 'Apenas uma medição registrada até agora' : 'Sem histórico de peso suficiente para tendência'}
                description={data.weightHistory.length === 1
                  ? `Último peso registrado: ${data.weightHistory[0].weight} kg em ${formatDateBR(data.weightHistory[0].date)}. Adicione medições nos próximos dias para visualizar a curva real de evolução.`
                  : 'Registre seu peso e circunferências periodicamente para acompanhar a evolução corporal sem dados inventados.'}
                action={<Link href="/evolucao"><Button size="sm" variant="primary"><Plus className="w-3.5 h-3.5" /> Registrar peso</Button></Link>}
              />
            </div>
          )}
        </Card>

        <Card className="p-5 flex flex-col justify-between space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-white mb-1">Regularidade & Treinos</h3>
            <p className="text-xs text-nx-muted">Consistência nos últimos 7 dias</p>
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-nx-muted mb-1.5"><span>Dias com diário registrado</span><span className="font-mono-num text-white">{data.series14Days.slice(-7).filter((d: any) => d.logged).length} / 7</span></div>
              <ProgressBar value={data.series14Days.slice(-7).filter((d: any) => d.logged).length} max={7} />
            </div>
            <div>
              <div className="flex justify-between text-xs text-nx-muted mb-1.5"><span>Aderência média à meta calórica (dias registrados)</span><span className="font-mono-num text-white">{kpis.adherencePct}%</span></div>
              <ProgressBar value={kpis.adherencePct} max={100} color="#4ade80" />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-white/[0.03] border border-nx-border">
                <Footprints className="w-4 h-4 text-[#d4ff3f] mb-1.5" />
                <div className="font-mono-num text-xl font-semibold text-white">{kpis.workoutsThisWeek}</div>
                <div className="text-[11px] text-nx-muted">treinos nesta semana</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-nx-border">
                <Utensils className="w-4 h-4 text-white/70 mb-1.5" />
                <div className="font-mono-num text-xl font-semibold text-white">{formatNum(kpis.avgCalories7d)}</div>
                <div className="text-[11px] text-nx-muted">kcal médios/dia registrado</div>
              </div>
            </div>
            {data.activePlan && (
              <Link href="/plano" className="block p-3 rounded-xl border border-[#d4ff3f]/20 bg-[#d4ff3f]/[0.05] hover:bg-[#d4ff3f]/10 transition-colors">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#d4ff3f] font-medium">Plano ativo</span>
                  <Badge tone="accent">{data.activePlan.scope === 'weekly' ? 'Semanal' : 'Diário'}</Badge>
                </div>
                <p className="text-sm text-white font-medium mt-1 truncate">{data.activePlan.name}</p>
              </Link>
            )}
            <Link href="/assistente" className="block">
              <Button variant="outline" className="w-full text-xs"><Sparkles className="w-3.5 h-3.5 text-[#d4ff3f]" /> Perguntar ao assistente IA</Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  )
}
