'use client'

import React, { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeftRight,
  BookMarked,
  Check,
  ChefHat,
  Copy,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useSession } from '@/components/shell'
import { Badge, Button, Card, EmptyState, Input, Modal, NumberField, PageSkeleton, PrepBadge, ProgressBar, Select, TabBar, Textarea, WarningBanner, useToast } from '@/components/ui'
import { PortionQuantity } from '@/components/portion-quantity'
import { FoodPickerModal } from '@/components/food-picker'
import { apiFetch, downloadBlob, formatNum, todayLocalStr } from '@/lib/client/api'
import { MEAL_TYPES, OBJECTIVES, type FoodItem, type MealType, type Objective } from '@/lib/nutrition/types'
import { scaleNutrients } from '@/lib/nutrition/engine'

type Tab = 'plano' | 'compras' | 'receitas'

function PlannerInner() {
  const { profile } = useSession()
  const { toast } = useToast()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [tab, setTab] = useState<Tab>('plano')
  const [plans, setPlans] = useState<any[]>([])
  const [planData, setPlanData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [selectedDay, setSelectedDay] = useState<number>(0)
  const [genOpen, setGenOpen] = useState<boolean>(() => searchParams.get('generate') === '1')
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)

  // Form gerador
  const [scope, setScope] = useState<'daily' | 'weekly'>('weekly')
  const [objective, setObjective] = useState<Objective>((profile?.objective as Objective) || 'hypertrophy')
  const [budgetLevel, setBudgetLevel] = useState<'low' | 'medium' | 'high'>((profile?.budgetLevel as any) || 'medium')
  const [mealsPerDay, setMealsPerDay] = useState<number>(profile?.mealsPerDay || 4)
  const [customMeals, setCustomMeals] = useState<MealType[]>([])
  const [planName, setPlanName] = useState('')

  // Substituição
  const [subModal, setSubModal] = useState<{ item: any; loading: boolean; alternatives: any[]; error?: string } | null>(null)
  const [applyingSub, setApplyingSub] = useState(false)

  // Edição item inline
  const [editItemId, setEditItemId] = useState<number | null>(null)
  const [editGrams, setEditGrams] = useState(100)
  const [editFood, setEditFood] = useState<any | null>(null)
  const [editPortions, setEditPortions] = useState<{ label: string; weight_g: number }[]>([])
  const [editPortionsLoading, setEditPortionsLoading] = useState(false)

  // Aplicar plano no diário
  const [applyModal, setApplyModal] = useState(false)
  const [applyDate, setApplyDate] = useState(todayLocalStr())
  const [applyDay, setApplyDay] = useState(0)
  const [applyingPlan, setApplyingPlan] = useState(false)
  const [deletePlanConfirm, setDeletePlanConfirm] = useState(false)

  // Receitas
  const [recipes, setRecipes] = useState<any[]>([])
  const [recipesLoaded, setRecipesLoaded] = useState(false)
  const [recipeModal, setRecipeModal] = useState(false)
  const [recipeName, setRecipeName] = useState('')
  const [recipeServings, setRecipeServings] = useState(2)
  const [recipeInstructions, setRecipeInstructions] = useState('')
  const [recipeIngredients, setRecipeIngredients] = useState<{ food: FoodItem; grams: number; portions?: { label: string; weight_g: number }[] }[]>([])
  const [recipePickerOpen, setRecipePickerOpen] = useState(false)
  const [savingRecipe, setSavingRecipe] = useState(false)
  const [logRecipeTarget, setLogRecipeTarget] = useState<any>(null)
  const [logRecipeGrams, setLogRecipeGrams] = useState(150)
  const [logRecipeDate, setLogRecipeDate] = useState(todayLocalStr())
  const [logRecipeMealType, setLogRecipeMealType] = useState('lunch')
  const [loggingRecipe, setLoggingRecipe] = useState(false)

  // Balança em tempo real da receita em edição (recalcula a cada grama alterada)
  const recipeTotals = recipeIngredients.reduce(
    (acc, ing) => {
      const n = scaleNutrients(ing.food, ing.grams || 0)
      return { calories: acc.calories + n.calories, protein: acc.protein + n.protein, carbs: acc.carbs + n.carbs, fat: acc.fat + n.fat }
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )
  const recipeServingsSafe = Math.max(1, recipeServings || 1)

  // Edição inline do item do plano: carrega as porções do alimento para permitir editar por g ou por colher/fatia/unidade
  async function beginEditPlanItem(it: any) {
    setEditItemId(it.id)
    setEditGrams(Number(it.quantity_g))
    setEditPortions([])
    setEditFood({ id: it.food_id ?? undefined, name: it.food_name })
    if (it.food_id) {
      setEditPortionsLoading(true)
      try {
        const res = await apiFetch(`/api/foods/${it.food_id}?fields=portions`)
        if (res?.food) setEditFood(res.food)
        if (Array.isArray(res?.portions)) setEditPortions(res.portions)
      } catch {} finally {
        setEditPortionsLoading(false)
      }
    }
  }

  const loadPlans = useCallback(async (preferredId?: number) => {
    try {
      const res = await apiFetch('/api/planner')
      setPlans(res.plans)
      if (preferredId) {
        const full = await apiFetch(`/api/planner/${preferredId}`)
        setPlanData(full)
        setSelectedDay(full.days?.[0]?.dayOfWeek ?? 0)
      } else if (res.activePlan) {
        setPlanData(res.activePlan)
        setSelectedDay(res.activePlan.days?.[0]?.dayOfWeek ?? 0)
      } else {
        setPlanData(null)
      }
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    loadPlans()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (tab === 'receitas') loadRecipes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  async function loadRecipes() {
    try {
      const res = await apiFetch('/api/recipes')
      setRecipes(res.recipes)
      setRecipesLoaded(true)
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  async function generatePlan() {
    setGenerating(true)
    setGenError(null)
    try {
      const res = await apiFetch('/api/planner/generate', {
        method: 'POST',
        body: JSON.stringify({
          scope,
          objective,
          budgetLevel,
          mealsPerDay,
          desiredMeals: customMeals.length ? customMeals : undefined,
          name: planName.trim() || undefined,
        }),
      })
      setPlanData(res)
      setSelectedDay(res.days?.[0]?.dayOfWeek ?? 0)
      setGenOpen(false)
      setPlanName('')
      toast(scope === 'weekly' ? 'Planejamento semanal gerado com sucesso!' : 'Dieta diária gerada com sucesso!', 'success')
      await loadPlans(res.plan?.id)
    } catch (err: any) {
      setGenError(err.message || 'Não foi possível gerar o plano.')
    } finally {
      setGenerating(false)
    }
  }

  async function updateItemInPlan(itemId: number, foodId: number | undefined, quantityG: number) {
    if (!planData?.plan) return
    try {
      const res = await apiFetch(`/api/planner/${planData.plan.id}`, {
        method: 'PUT',
        body: JSON.stringify({ action: 'update_item', itemId, foodId, quantityG }),
      })
      setPlanData(res)
      setEditItemId(null)
      return true
    } catch (err: any) {
      toast(err.message, 'error')
      return false
    }
  }

  async function openSubstitutions(item: any) {
    setSubModal({ item, loading: true, alternatives: [] })
    try {
      const res = await apiFetch('/api/planner/substitute', {
        method: 'POST',
        body: JSON.stringify({ planId: planData.plan.id, itemId: item.id }),
      })
      setSubModal({ item, loading: false, alternatives: res.alternatives || [], error: res.message })
    } catch (err: any) {
      setSubModal({ item, loading: false, alternatives: [], error: err.message })
    }
  }

  async function applyAlternative(alt: any) {
    setApplyingSub(true)
    const ok = await updateItemInPlan(subModal!.item.id, alt.food.id, alt.grams)
    setApplyingSub(false)
    if (ok) {
      toast(`Substituído por ${alt.food.name} (${alt.grams}g). Plano recalculado!`, 'success')
      setSubModal(null)
    }
  }

  async function applyPlanToDiary() {
    setApplyingPlan(true)
    try {
      const res = await apiFetch(`/api/planner/${planData.plan.id}`, {
        method: 'POST',
        body: JSON.stringify({ date: applyDate, dayOfWeek: applyDay || undefined }),
      })
      toast(`Plano aplicado no diário de ${applyDate.split('-').reverse().join('/')} (${res.mealCount} refeições)!`, 'success')
      setApplyModal(false)
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setApplyingPlan(false)
    }
  }

  async function toggleShoppingItem(itemKey: string, checked: boolean) {
    if (!planData?.plan) return
    // Atualização otimista na UI com rollback em erro
    const prev = planData
    setPlanData({
      ...planData,
      shopping: planData.shopping.map((g: any) => ({
        ...g,
        items: g.items.map((it: any) => (it.itemKey === itemKey ? { ...it, checked } : it)),
      })),
    })
    try {
      await apiFetch('/api/planner/shopping', {
        method: 'POST',
        body: JSON.stringify({ planId: planData.plan.id, itemKey, checked }),
      })
    } catch (err: any) {
      setPlanData(prev)
      toast(err.message, 'error')
    }
  }

  function exportShoppingList() {
    if (!planData) return
    const lines: string[] = [`LISTA DE COMPRAS — NUTRIX`, `Plano: ${planData.plan.name}`, `Data de geração: ${new Date().toLocaleDateString('pt-BR')}`, '']
    for (const group of planData.shopping) {
      lines.push(`[ ${group.categoryLabel.toUpperCase()} ]`)
      for (const it of group.items) {
        lines.push(`${it.checked ? '[x]' : '[ ]'} ${it.name} — ${it.purchaseLabel}${it.approxUnits ? ` (~${it.approxUnits})` : ''}`)
      }
      lines.push('')
    }
    downloadBlob(lines.join('\n'), `lista-de-compras-nutrix.txt`, 'text/plain;charset=utf-8')
    toast('Lista de compras baixada em .txt.', 'success')
  }

  async function saveRecipe() {
    setSavingRecipe(true)
    try {
      await apiFetch('/api/recipes', {
        method: 'POST',
        body: JSON.stringify({
          name: recipeName,
          servings: recipeServings,
          instructions: recipeInstructions,
          ingredients: recipeIngredients.map((i) => ({ foodId: i.food.id, quantityG: i.grams })),
        }),
      })
      toast('Receita salva com cálculo nutricional real!', 'success')
      setRecipeModal(false)
      setRecipeName('')
      setRecipeInstructions('')
      setRecipeIngredients([])
      await loadRecipes()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setSavingRecipe(false)
    }
  }

  async function logRecipeToDiary() {
    setLoggingRecipe(true)
    try {
      await apiFetch('/api/diary', {
        method: 'POST',
        body: JSON.stringify({
          entryDate: logRecipeDate,
          mealType: logRecipeMealType,
          items: [{ recipeId: logRecipeTarget.id, quantityG: logRecipeGrams }],
        }),
      })
      toast(`${logRecipeTarget.name} registrado no diário!`, 'success')
      setLogRecipeTarget(null)
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLoggingRecipe(false)
    }
  }

  if (loading) return <PageSkeleton />

  const currentDay = planData?.days?.find((d: any) => d.dayOfWeek === selectedDay) || planData?.days?.[0]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Planejamento alimentar</h1>
          <p className="text-sm text-nx-muted mt-1">Dietas geradas pelo motor matemático com alimentos reais, substituições equivalentes e lista de compras.</p>
        </div>
        <Button variant="primary" onClick={() => setGenOpen(!genOpen)}>
          <Sparkles className="w-4 h-4" /> {genOpen ? 'Fechar gerador' : 'Gerar nova dieta'}
        </Button>
      </div>

      {/* Tabs */}
      <TabBar
        ariaLabel="Seções do planejamento"
        value={tab}
        onChange={(id) => setTab(id as Tab)}
        tabs={[
          { id: 'plano', label: 'Plano alimentar', shortLabel: 'Plano', icon: ChefHat },
          { id: 'compras', label: 'Lista de compras', shortLabel: 'Compras', icon: ShoppingCart },
          { id: 'receitas', label: 'Receitas', icon: BookMarked },
        ]}
      />

      {/* Gerador */}
      {genOpen && (
        <Card className="p-5 sm:p-6 border-[#d4ff3f]/25 bg-[#0d0e0c] animate-slide-up">
          <h2 className="font-display text-lg font-semibold text-white mb-1">Gerador automático de dietas</h2>
          <p className="text-xs text-nx-muted mb-5">Nenhuma receita é inventada por IA aqui: o planejador seleciona alimentos reais do seu banco nutricional, calcula gramas e respeita suas alergias e preferências.</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="nx-label">Abrangência</label>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setScope('daily')} className={`py-2.5 rounded-xl text-xs font-semibold border ${scope === 'daily' ? 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f]' : 'border-nx-border text-nx-muted'}`}>Diária</button>
                <button type="button" onClick={() => setScope('weekly')} className={`py-2.5 rounded-xl text-xs font-semibold border ${scope === 'weekly' ? 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f]' : 'border-nx-border text-nx-muted'}`}>Semanal (7 dias)</button>
              </div>
            </div>
            <div>
              <label className="nx-label">Objetivo</label>
              <Select value={objective} onChange={(e) => setObjective(e.target.value as Objective)}>
                {OBJECTIVES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
            <div>
              <label className="nx-label">Orçamento</label>
              <Select value={budgetLevel} onChange={(e) => setBudgetLevel(e.target.value as any)}>
                <option value="low">Econômico (baixo custo)</option>
                <option value="medium">Moderado</option>
                <option value="high">Flexível</option>
              </Select>
            </div>
            <div>
              <label className="nx-label">Nº de refeições</label>
              <Select value={mealsPerDay} onChange={(e) => { setMealsPerDay(Number(e.target.value)); setCustomMeals([]) }} disabled={customMeals.length > 0}>
                {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} refeições</option>)}
              </Select>
            </div>
          </div>

          <div className="mt-4">
            <label className="nx-label">Refeições personalizadas (opcional — deixe vazio para usar {mealsPerDay} refeições automáticas)</label>
            <div className="flex flex-wrap gap-1.5">
              {MEAL_TYPES.map((m) => {
                const active = customMeals.includes(m.value)
                return (
                  <button
                    type="button"
                    key={m.value}
                    onClick={() => {
                      const next = active ? customMeals.filter((x) => x !== m.value) : [...customMeals, m.value]
                      setCustomMeals(next)
                      if (next.length) setMealsPerDay(Math.max(2, Math.min(6, next.length)))
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-all ${active ? 'bg-[#d4ff3f]/15 border-[#d4ff3f]/40 text-white' : 'border-nx-border text-nx-muted hover:text-white'}`}
                  >
                    {m.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-4">
            <label className="nx-label">Nome do plano (opcional)</label>
            <Input value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="Ex: Cutting de verão — Semana 1" />
          </div>

          {genError && <div className="mt-4"><WarningBanner warnings={[{ code: 'GEN', severity: 'critical', title: 'Não foi possível gerar', message: genError }]} /></div>}

          <div className="mt-5 flex justify-end">
            <Button variant="primary" loading={generating} onClick={generatePlan}>
              <Sparkles className="w-4 h-4" /> Gerar {scope === 'weekly' ? 'plano semanal' : 'dieta diária'}
            </Button>
          </div>
        </Card>
      )}

      {/* TAB PLANO */}
      {tab === 'plano' && (
        <>
          {planData ? (
            <div className="space-y-5">
              <Card className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <Badge tone={planData.plan.is_active ? 'accent' : 'neutral'}>{planData.plan.is_active ? 'Plano ativo' : planData.plan.scope === 'weekly' ? 'Plano semanal' : 'Plano diário'}</Badge>
                      <span className="text-xs text-nx-dim">Criado em {new Date(planData.plan.created_at.replace(' ', 'T') + 'Z').toLocaleDateString('pt-BR')}</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-white">{planData.plan.name}</h2>
                    <p className="text-xs text-nx-muted mt-1 font-mono-num">
                      Meta: {formatNum(planData.plan.target_calories)} kcal · P {formatNum(planData.plan.target_protein_g)}g · C {formatNum(planData.plan.target_carbs_g)}g · G {formatNum(planData.plan.target_fat_g)}g
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Select
                      className="w-auto text-xs py-2"
                      value={planData.plan.id}
                      onChange={async (e) => {
                        const id = Number(e.target.value)
                        const full = await apiFetch(`/api/planner/${id}`)
                        setPlanData(full)
                        setSelectedDay(full.days?.[0]?.dayOfWeek ?? 0)
                      }}
                    >
                      {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                    {!planData.plan.is_active && (
                      <Button size="sm" variant="secondary" onClick={async () => {
                        await apiFetch(`/api/planner/${planData.plan.id}`, { method: 'PUT', body: JSON.stringify({ action: 'activate' }) })
                        toast('Plano marcado como ativo.', 'success')
                        loadPlans(planData.plan.id)
                      }}>Ativar</Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => { setApplyDate(todayLocalStr()); setApplyDay(currentDay?.dayOfWeek || 0); setApplyModal(true) }}>
                      <Plus className="w-3.5 h-3.5" /> Enviar ao diário
                    </Button>
                    <button onClick={() => setDeletePlanConfirm(true)} className="p-2 text-nx-dim hover:text-[#f25555]"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>

                {planData.plan.scope === 'weekly' && (
                  <div className="flex flex-wrap gap-1.5 mt-5">
                    {planData.days.map((d: any) => (
                      <button
                        key={d.dayOfWeek}
                        onClick={() => setSelectedDay(d.dayOfWeek)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap border transition-all ${(currentDay?.dayOfWeek ?? 0) === d.dayOfWeek ? 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f] font-semibold' : 'border-nx-border text-nx-muted hover:text-white'}`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                )}
              </Card>

              {currentDay && (
                <Card className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-nx-border mb-4">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-white">{planData.plan.scope === 'weekly' ? currentDay.label : 'Distribuição do dia'}</h3>
                      <p className="text-xs text-nx-muted mt-0.5">Clique em Substituir para ver opções equivalentes que respeitam suas restrições.</p>
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num text-xl font-bold text-[#d4ff3f]">{formatNum(currentDay.totals.calories)} <span className="text-xs text-nx-muted font-normal">kcal</span></div>
                      <div className="text-xs text-nx-muted font-mono-num">
                        P {formatNum(currentDay.totals.protein, 0)}g · C {formatNum(currentDay.totals.carbs, 0)}g · G {formatNum(currentDay.totals.fat, 0)}g
                      </div>
                    </div>
                  </div>

                  {Object.values(
                    currentDay.items.reduce((acc: Record<string, any>, it: any) => {
                      if (!acc[it.meal_type]) acc[it.meal_type] = { label: it.meal_label, items: [] }
                      acc[it.meal_type].items.push(it)
                      return acc
                    }, {}),
                  ).map((group: any) => {
                    const groupCal = group.items.reduce((s: number, i: any) => s + i.calories, 0)
                    const groupP = group.items.reduce((s: number, i: any) => s + i.protein_g, 0)
                    return (
                      <div key={group.label} className="mb-6 last:mb-0">
                        <div className="flex items-center justify-between mb-2.5">
                          <h4 className="text-sm font-semibold text-white">{group.label}</h4>
                          <span className="text-xs font-mono-num text-nx-muted">{formatNum(groupCal)} kcal · P {formatNum(groupP, 1)}g</span>
                        </div>
                        <div className="space-y-2">
                          {group.items.map((it: any) => (
                            <div key={it.id} className="p-3 rounded-xl bg-white/[0.02] border border-nx-border hover:border-[#2e2e34] transition-colors space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 basis-[180px]">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-medium text-white">{it.food_name}</span>
                                    {it.prep_state && <PrepBadge state={it.prep_state} />}
                                  </div>
                                  <p className="text-xs text-nx-muted mt-1 font-mono-num">
                                    {editItemId === it.id && it.quantity_g > 0 ? (
                                      <>
                                        <span className="text-[#d4ff3f] font-semibold">{formatNum((it.calories / it.quantity_g) * editGrams, 0)} kcal</span>
                                        {' '}· P {formatNum((it.protein_g / it.quantity_g) * editGrams, 1)}g · C {formatNum((it.carbs_g / it.quantity_g) * editGrams, 1)}g · G {formatNum((it.fat_g / it.quantity_g) * editGrams, 1)}g · Fib {formatNum((it.fiber_g / it.quantity_g) * editGrams, 1)}g
                                        <span className="text-[#d4ff3f]/80"> (novo total)</span>
                                      </>
                                    ) : (
                                      <>
                                        {formatNum(it.calories, 0)} kcal · P {formatNum(it.protein_g, 1)}g · C {formatNum(it.carbs_g, 1)}g · G {formatNum(it.fat_g, 1)}g · Fib {formatNum(it.fiber_g, 1)}g
                                      </>
                                    )}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {editItemId !== it.id && (
                                    <button
                                      onClick={() => beginEditPlanItem(it)}
                                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-nx-border text-xs font-mono-num text-white flex items-center gap-1.5"
                                    >
                                      {formatNum(it.quantity_g)} g <Pencil className="w-3 h-3 text-nx-dim" />
                                    </button>
                                  )}
                                  <Button size="sm" variant="outline" onClick={() => openSubstitutions(it)}>
                                    <ArrowLeftRight className="w-3.5 h-3.5" /> Substituir
                                  </Button>
                                  <button
                                    onClick={async () => {
                                      const res = await apiFetch(`/api/planner/${planData.plan.id}`, { method: 'PUT', body: JSON.stringify({ action: 'delete_item', itemId: it.id }) })
                                      setPlanData(res)
                                      toast('Item removido e totais recalculados.', 'info')
                                    }}
                                    className="p-1.5 text-nx-dim hover:text-[#f25555]"
                                    title="Remover do plano"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {editItemId === it.id && (
                                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-nx-border">
                                  <PortionQuantity compact food={editFood} portions={editPortions} grams={editGrams} onGramsChange={setEditGrams} loading={editPortionsLoading} />
                                  <Button size="sm" variant="primary" onClick={() => updateItemInPlan(it.id, undefined, editGrams)}>OK</Button>
                                  <button onClick={() => setEditItemId(null)} className="p-1.5 text-nx-muted hover:text-white" aria-label="Cancelar edição"><X className="w-4 h-4" /></button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </Card>
              )}
            </div>
          ) : (
            <EmptyState
              icon={ChefHat}
              title="Você ainda não tem um plano alimentar"
              description="Gere uma dieta diária ou planejamento semanal completo usando alimentos reais da base (TACO, USDA e seus cadastros), respeitando todas as suas restrições."
              action={<Button variant="primary" onClick={() => setGenOpen(true)}><Sparkles className="w-4 h-4" /> Abrir gerador de dietas</Button>}
            />
          )}
        </>
      )}

      {/* TAB COMPRAS */}
      {tab === 'compras' && (
        <div className="space-y-5">
          {!planData ? (
            <EmptyState icon={ShoppingCart} title="Nenhum plano para gerar lista de compras" description="Crie um plano alimentar (diário ou semanal) e sua lista de compras semanal será montada automaticamente por categoria." action={<Button variant="primary" onClick={() => { setTab('plano'); setGenOpen(true) }}>Gerar plano</Button>} />
          ) : (
            <>
              <Card className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">Lista de compras — {planData.plan.name}</h3>
                    <p className="text-xs text-nx-muted mt-0.5">
                      {planData.plan.scope === 'weekly' ? 'Quantidades somadas para os 7 dias do planejamento.' : 'Quantidades referentes a 1 dia (multiplique por 7 para a semana).'} Marque os itens conforme for comprando.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={exportShoppingList}><Download className="w-3.5 h-3.5" /> Baixar .txt</Button>
                    <Button size="sm" variant="ghost" onClick={() => {
                      const text = planData.shopping.map((g: any) => `${g.categoryLabel}:\n` + g.items.map((i: any) => `- ${i.name} (${i.purchaseLabel})`).join('\n')).join('\n\n')
                      navigator.clipboard?.writeText(text).then(() => toast('Lista copiada para a área de transferência.', 'success'))
                    }}><Copy className="w-3.5 h-3.5" /></Button>
                  </div>
                </div>
                {(() => {
                  const allItems = planData.shopping.flatMap((g: any) => g.items)
                  const bought = allItems.filter((i: any) => i.checked).length
                  return (
                    <div className="mt-4">
                      <div className="flex justify-between text-xs text-nx-muted mb-1.5"><span>Progresso das compras</span><span className="font-mono-num text-white">{bought} / {allItems.length} itens</span></div>
                      <ProgressBar value={bought} max={allItems.length || 1} />
                    </div>
                  )
                })()}
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {planData.shopping.map((g: any) => (
                  <Card key={g.categoryLabel} className="p-5">
                    <h4 className="text-xs uppercase tracking-wider font-semibold text-nx-muted mb-3">{g.categoryLabel}</h4>
                    <div className="space-y-2">
                      {g.items.map((it: any) => (
                        <label key={it.itemKey} className={`flex items-start gap-3 p-2.5 rounded-lg cursor-pointer transition-colors ${it.checked ? 'bg-white/[0.02] opacity-60' : 'hover:bg-white/[0.03]'}`}>
                          <input type="checkbox" checked={it.checked} onChange={(e) => toggleShoppingItem(it.itemKey, e.target.checked)} className="mt-1 accent-[#d4ff3f] w-4 h-4" />
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm text-white ${it.checked ? 'line-through text-nx-muted' : ''}`}>{it.name}</div>
                            <div className="text-xs text-nx-muted font-mono-num mt-0.5">{it.purchaseLabel}{it.approxUnits ? ` · aprox. ${it.approxUnits}` : ''}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB RECEITAS */}
      {tab === 'receitas' && (
        <div className="space-y-5">
          <div className="flex justify-between items-center">
            <p className="text-sm text-nx-muted">Crie suas receitas com ingredientes da base e o NUTRIX calcula os nutrientes totais e por porção.</p>
            <Button variant="primary" onClick={() => setRecipeModal(true)}><Plus className="w-4 h-4" /> Nova receita</Button>
          </div>

          {!recipesLoaded ? (
            <PageSkeleton />
          ) : recipes.length === 0 ? (
            <EmptyState icon={BookMarked} title="Nenhuma receita cadastrada" description="Monte receitas como patê de frango, panqueca de aveia ou pratos caseiros e adicione ao diário com um clique." action={<Button variant="secondary" onClick={() => setRecipeModal(true)}>Criar primeira receita</Button>} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {recipes.map((r) => (
                <Card key={r.id} className="p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex justify-between items-start">
                      <h3 className="font-display text-base font-semibold text-white">{r.name}</h3>
                      <Badge tone="accent">{r.servings} {r.servings === 1 ? 'porção' : 'porções'}</Badge>
                    </div>
                    <div className="mt-4 p-3 rounded-xl bg-white/[0.03] border border-nx-border">
                      <div className="text-[10px] uppercase tracking-wider text-nx-muted">Por porção</div>
                      <div className="font-mono-num text-xl font-bold text-[#d4ff3f] mt-0.5">{formatNum(r.perServing.calories)} <span className="text-xs font-normal text-nx-muted">kcal</span></div>
                      <div className="text-xs text-nx-muted font-mono-num mt-1">P {formatNum(r.perServing.protein, 1)}g · C {formatNum(r.perServing.carbs, 1)}g · G {formatNum(r.perServing.fat, 1)}g</div>
                    </div>
                    <ul className="mt-3 space-y-1 text-xs text-nx-muted">
                      {r.ingredients.slice(0, 6).map((ing: any) => (
                        <li key={ing.id} className="flex justify-between"><span className="truncate mr-2">{ing.food_name || 'Ingrediente removido'}</span><span className="font-mono-num shrink-0">{formatNum(ing.quantity_g)} g</span></li>
                      ))}
                    </ul>
                    {r.instructions && <p className="text-xs text-nx-dim mt-3 line-clamp-3 italic">{r.instructions}</p>}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-nx-border">
                    <Button size="sm" variant="secondary" onClick={() => { setLogRecipeTarget(r); setLogRecipeGrams(Math.round(r.totalWeightG / r.servings)) }}><Plus className="w-3.5 h-3.5" /> Diário</Button>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/recipes/${r.id}`, { method: 'DELETE' })
                        toast('Receita excluída.', 'info')
                        loadRecipes()
                      }}
                      className="p-1.5 text-nx-dim hover:text-[#f25555]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL SUBSTITUIÇÕES */}
      <Modal
        open={Boolean(subModal)}
        onClose={() => setSubModal(null)}
        title="Substituição nutricionalmente equivalente"
        subtitle={subModal ? `Substituindo: ${subModal.item.food_name} (${subModal.item.quantity_g}g)` : ''}
        wide
      >
        {subModal?.loading ? (
          <div className="py-12 flex justify-center"><RefreshCw className="w-6 h-6 animate-spin text-[#d4ff3f]" /></div>
        ) : subModal?.error || !subModal?.alternatives?.length ? (
          <p className="text-sm text-nx-muted py-6 text-center">{subModal?.error || 'Nenhuma alternativa equivalente encontrada respeitando todas as restrições informadas.'}</p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-nx-muted mb-2">Opções que preservam calorias, proteínas e perfil nutricional — sem alérgenos nem alimentos restritos do seu perfil.</p>
            {subModal.alternatives.map((alt: any) => {
              const nut = alt.nutrition
              return (
                <div key={alt.food.id} className="p-4 rounded-xl border border-nx-border bg-white/[0.02] flex flex-wrap items-center justify-between gap-4">
                  <div className="flex-1 min-w-[200px]">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{alt.food.name}</span>
                      <PrepBadge state={alt.food.prep_state} />
                    </div>
                    <p className="text-xs text-[#d4ff3f] mt-1">{alt.reason}</p>
                    <p className="text-xs text-nx-muted font-mono-num mt-1">
                      P {formatNum(nut?.protein ?? alt.nutrition?.protein, 1)}g · C {formatNum(nut?.carbs, 1)}g · G {formatNum(nut?.fat, 1)}g · {nut ? formatNum(nut.calories) : ''} kcal
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="font-mono-num text-base font-bold text-white">{alt.grams} g</div>
                      <div className="text-[10px] text-nx-dim">Equiv. {alt.similarityPct}%</div>
                    </div>
                    <Button size="sm" variant="primary" loading={applyingSub} onClick={() => applyAlternative(alt)}>Usar</Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Modal>

      {/* MODAL APLICAR NO DIÁRIO */}
      <Modal open={applyModal} onClose={() => setApplyModal(false)} title="Enviar plano para o Diário Alimentar" subtitle="As refeições do plano serão adicionadas ao diário real no dia escolhido.">
        <div className="space-y-4">
          <div>
            <label className="nx-label">Data de destino</label>
            <Input type="date" value={applyDate} onChange={(e) => setApplyDate(e.target.value)} />
          </div>
          {planData?.plan.scope === 'weekly' && (
            <div>
              <label className="nx-label">Qual dia do planejamento aplicar?</label>
              <Select value={applyDay} onChange={(e) => setApplyDay(Number(e.target.value))}>
                {planData.days.map((d: any) => <option key={d.dayOfWeek} value={d.dayOfWeek}>{d.label}</option>)}
              </Select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setApplyModal(false)}>Cancelar</Button>
            <Button variant="primary" loading={applyingPlan} onClick={applyPlanToDiary}>Confirmar envio</Button>
          </div>
        </div>
      </Modal>

      {/* MODAL EXCLUIR PLANO */}
      <Modal open={deletePlanConfirm} onClose={() => setDeletePlanConfirm(false)} title="Excluir plano alimentar">
        <p className="text-sm text-nx-muted">Tem certeza que deseja excluir o plano <strong className="text-white">{planData?.plan.name}</strong>? Isso não apaga registros já enviados ao diário.</p>
        <div className="flex justify-end gap-2 mt-6">
          <Button variant="ghost" onClick={() => setDeletePlanConfirm(false)}>Cancelar</Button>
          <Button variant="danger" onClick={async () => {
            await apiFetch(`/api/planner/${planData.plan.id}`, { method: 'DELETE' })
            setDeletePlanConfirm(false)
            toast('Plano excluído.', 'info')
            loadPlans()
          }}>Excluir plano</Button>
        </div>
      </Modal>

      {/* MODAL NOVA RECEITA */}
      <Modal open={recipeModal} onClose={() => setRecipeModal(false)} title="Criar nova receita" subtitle="Nutrientes calculados pelos ingredientes reais do banco." wide>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="nx-label">Nome da receita</label>
              <Input value={recipeName} onChange={(e) => setRecipeName(e.target.value)} placeholder="Ex: Bowl de frango com batata doce" />
            </div>
            <div>
              <label className="nx-label">Rende quantas porções?</label>
              <NumberField min={1} max={50} allowDecimal={false} value={recipeServings} onValueChange={setRecipeServings} />
            </div>
          </div>

          <div>
            <label className="nx-label">Ingredientes</label>
            <div className="space-y-2 mb-2">
              {recipeIngredients.map((ing, idx) => (
                <div key={idx} className="p-2.5 rounded-lg bg-white/[0.03] border border-nx-border text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white flex-1 truncate">{ing.food.name}</span>
                    <button onClick={() => setRecipeIngredients((prev) => prev.filter((_, i) => i !== idx))} className="text-nx-dim hover:text-[#f25555]" aria-label={`Remover ${ing.food.name}`}><X className="w-4 h-4" /></button>
                  </div>
                  <PortionQuantity compact food={ing.food} portions={ing.portions || []} grams={ing.grams} onGramsChange={(v) => setRecipeIngredients((prev) => prev.map((x, i) => (i === idx ? { ...x, grams: v } : x)))} />
                </div>
              ))}
            </div>
            <Button size="sm" variant="secondary" onClick={() => setRecipePickerOpen(true)}><Plus className="w-3.5 h-3.5" /> Adicionar ingrediente</Button>
          </div>

          {recipeIngredients.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#d4ff3f]/[0.06] border border-[#d4ff3f]/20 text-xs font-mono-num space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-nx-muted font-sans">Total da receita</span>
                <span className="text-[#d4ff3f] font-semibold">{formatNum(recipeTotals.calories)} kcal</span>
              </div>
              <div className="text-white">P {formatNum(recipeTotals.protein, 1)}g · C {formatNum(recipeTotals.carbs, 1)}g · G {formatNum(recipeTotals.fat, 1)}g</div>
              <div className="text-nx-muted pt-1.5 border-t border-white/[0.06]">
                Por porção ({recipeServingsSafe}x): <span className="text-white">{formatNum(recipeTotals.calories / recipeServingsSafe)} kcal</span> · P {formatNum(recipeTotals.protein / recipeServingsSafe, 1)}g · C {formatNum(recipeTotals.carbs / recipeServingsSafe, 1)}g · G {formatNum(recipeTotals.fat / recipeServingsSafe, 1)}g
              </div>
            </div>
          )}

          <div>
            <label className="nx-label">Modo de preparo / observações</label>
            <Textarea value={recipeInstructions} onChange={(e) => setRecipeInstructions(e.target.value)} placeholder="Como preparar..." />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRecipeModal(false)}>Cancelar</Button>
            <Button variant="primary" loading={savingRecipe} onClick={saveRecipe}>Salvar receita</Button>
          </div>
        </div>
      </Modal>

      <FoodPickerModal
        open={recipePickerOpen}
        onClose={() => setRecipePickerOpen(false)}
        onSelect={(sel) => setRecipeIngredients((prev) => [...prev, { food: sel.food, grams: sel.grams, portions: sel.portions || [] }])}
        title="Escolher ingrediente da base"
        actionLabel="Adicionar ingrediente"
      />

      {/* MODAL REGISTRAR RECEITA NO DIÁRIO */}
      <Modal open={Boolean(logRecipeTarget)} onClose={() => setLogRecipeTarget(null)} title={`Registrar receita: ${logRecipeTarget?.name}`}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="nx-label">Data</label>
              <Input type="date" value={logRecipeDate} onChange={(e) => setLogRecipeDate(e.target.value)} />
            </div>
            <div>
              <label className="nx-label">Refeição</label>
              <Select value={logRecipeMealType} onChange={(e) => setLogRecipeMealType(e.target.value)}>
                {MEAL_TYPES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </Select>
            </div>
            <div>
              <label className="nx-label">Quantidade (g prontos)</label>
              <NumberField min={1} max={5000} value={logRecipeGrams} onValueChange={setLogRecipeGrams} />
            </div>
          </div>
          {logRecipeTarget?.per100 && (
            <p className="text-xs text-nx-muted font-mono-num">
              Estimado para {logRecipeGrams}g: {formatNum((logRecipeTarget.per100.calories * logRecipeGrams) / 100)} kcal · P {formatNum((logRecipeTarget.per100.protein * logRecipeGrams) / 100, 1)}g
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLogRecipeTarget(null)}>Cancelar</Button>
            <Button variant="primary" loading={loggingRecipe} onClick={logRecipeToDiary}>Registrar</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default function PlannerPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PlannerInner />
    </Suspense>
  )
}
