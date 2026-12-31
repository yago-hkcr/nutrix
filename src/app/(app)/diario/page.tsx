'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  ScanLine,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import { useSession } from '@/components/shell'
import { Badge, Button, Card, EmptyState, Input, Modal, PageSkeleton, ProgressBar, Select, Textarea, useToast, PrepBadge } from '@/components/ui'
import { PortionQuantity } from '@/components/portion-quantity'
import { FoodPickerModal, type SelectedFoodPortion } from '@/components/food-picker'
import { CaloriesWeekChart } from '@/components/charts'
import { apiFetch, formatDateBR, formatNum, shiftDateStr, todayLocalStr } from '@/lib/client/api'
import { MEAL_TYPES, type FoodItem } from '@/lib/nutrition/types'
import { scaleNutrients, sumNutrients } from '@/lib/nutrition/engine'

export default function DiaryPage() {
  const { currentGoal } = useSession()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const router = useRouter()
  const [date, setDate] = useState<string>(() => {
    const d = searchParams.get('date')
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayLocalStr()
  })
  const [dayData, setDayData] = useState<any>(null)
  const [series, setSeries] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [targetMealForPicker, setTargetMealForPicker] = useState<any>(null)

  // Modal nova refeição
  const [mealModalOpen, setMealModalOpen] = useState(false)
  const [newMealType, setNewMealType] = useState('lunch')
  const [newMealNotes, setNewMealNotes] = useState('')
  const [draftItems, setDraftItems] = useState<{ food: FoodItem; grams: number }[]>([])
  const [draftPickerOpen, setDraftPickerOpen] = useState(false)
  const [savingMeal, setSavingMeal] = useState(false)

  // Edição de gramas inline
  const [editingItemId, setEditingItemId] = useState<number | null>(null)
  const [editingGrams, setEditingGrams] = useState<number>(0)
  const [editFood, setEditFood] = useState<any | null>(null)
  const [editPortions, setEditPortions] = useState<{ label: string; weight_g: number }[]>([])
  const [editPortionsLoading, setEditPortionsLoading] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<{ kind: 'meal' | 'item'; id: number; label: string } | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const d = await apiFetch(`/api/diary?date=${date}`)
      setDayData(d)
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [date, toast])

  const loadSeries = useCallback(async () => {
    try {
      const start = shiftDateStr(date, -6)
      const res = await apiFetch(`/api/diary?start=${start}&end=${date}`)
      const goal = res.days?.[0]?.goal
      const chart = (res.days || []).map((d: any) => ({
        label: d.date.slice(8, 10) + '/' + d.date.slice(5, 7),
        calories: Math.round(d.totals.calories),
      }))
      setSeries(Object.assign(chart, { goalCal: goal?.calories_kcal }))
    } catch {}
  }, [date])

  useEffect(() => {
    setLoading(true)
    load()
    loadSeries()
  }, [load, loadSeries])

  async function appendToMeal(meal: any, sel: SelectedFoodPortion) {
    setBusyId(meal.id)
    try {
      const itemsPayload = [
        ...meal.items.map((it: any) => ({
          foodId: it.food_id,
          recipeId: it.recipe_id,
          quantityG: it.quantity_g,
          foodSnapshot: it.food_snapshot,
        })),
        { foodId: sel.food.id, quantityG: sel.grams, foodSnapshot: sel.food },
      ]
      await apiFetch(`/api/diary/${meal.id}`, {
        method: 'PUT',
        body: JSON.stringify({ items: itemsPayload }),
      })
      toast(`${sel.food.name} adicionado à refeição.`, 'success')
      await load()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  // Abre a edição inline já carregando as porções do alimento (colher, fatia, unidade...) para editar por g ou por porção
  async function beginEditItem(it: any) {
    setEditingItemId(it.id)
    setEditingGrams(Number(it.quantity_g))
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

  async function saveEditItem(item: any) {
    if (!editingGrams || editingGrams <= 0) {
      toast('Informe uma quantidade em gramas maior que zero.', 'error')
      return
    }
    setBusyId(item.id)
    try {
      await apiFetch(`/api/diary/items/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ quantityG: editingGrams }),
      })
      setEditingItemId(null)
      toast('Quantidade atualizada e nutrientes recalculados.', 'success')
      await load()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function createMeal() {
    if (draftItems.length === 0) {
      toast('Adicione pelo menos um alimento à refeição.', 'error')
      return
    }
    setSavingMeal(true)
    try {
      await apiFetch('/api/diary', {
        method: 'POST',
        body: JSON.stringify({
          entryDate: date,
          mealType: newMealType,
          mealLabel: MEAL_TYPES.find((m) => m.value === newMealType)?.label,
          notes: newMealNotes,
          items: draftItems.map((d) => ({ foodId: d.food.id, quantityG: d.grams, foodSnapshot: d.food })),
        }),
      })
      toast('Refeição registrada no diário com sucesso!', 'success')
      setMealModalOpen(false)
      setDraftItems([])
      setNewMealNotes('')
      await load()
      await loadSeries()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setSavingMeal(false)
    }
  }

  async function confirmDelete() {
    if (!deleteConfirm) return
    try {
      if (deleteConfirm.kind === 'meal') {
        await apiFetch(`/api/diary/${deleteConfirm.id}`, { method: 'DELETE' })
      } else {
        await apiFetch(`/api/diary/items/${deleteConfirm.id}`, { method: 'DELETE' })
      }
      toast('Registro excluído.', 'success')
      setDeleteConfirm(null)
      await load()
      await loadSeries()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  if (loading || !dayData) return <PageSkeleton />

  const goal = dayData.goal || currentGoal
  const kcalGoal = Number(goal?.calories_kcal || 0)
  const protGoal = Number(goal?.protein_g || 0)
  const carbGoal = Number(goal?.carbs_g || 0)
  const fatGoal = Number(goal?.fat_g || 0)
  const totals = dayData.totals
  const draftTotals = sumNutrients(draftItems.map((d) => {
    const n = scaleNutrients(d.food, d.grams)
    return { calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber }
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Diário alimentar</h1>
          <p className="text-sm text-nx-muted mt-1">Compare seu consumo real com as metas calculadas. Edite quantidades a qualquer momento.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => router.push('/scanner')}><ScanLine className="w-4 h-4" /> Escanear foto</Button>
          <Button variant="primary" onClick={() => setMealModalOpen(true)}><Plus className="w-4 h-4" /> Registrar refeição</Button>
        </div>
      </div>

      {/* Navegador de datas */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => setDate(shiftDateStr(date, -1))} className="p-2 rounded-lg hover:bg-white/5 text-nx-muted hover:text-white border border-nx-border" aria-label="Dia anterior"><ChevronLeft className="w-4 h-4" /></button>
          <div className="px-3 text-sm font-semibold text-white min-w-[130px] text-center">{formatDateBR(date)}{date === todayLocalStr() ? ' (Hoje)' : ''}</div>
          <button onClick={() => setDate(shiftDateStr(date, 1))} className="p-2 rounded-lg hover:bg-white/5 text-nx-muted hover:text-white border border-nx-border" aria-label="Próximo dia"><ChevronRight className="w-4 h-4" /></button>
          <button onClick={() => setDate(todayLocalStr())} className="text-xs text-[#d4ff3f] ml-2 hover:underline">Ir para hoje</button>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-nx-dim" />
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="bg-[#121214] border border-nx-border rounded-lg px-3 py-1.5 text-xs text-white outline-none focus:border-[#d4ff3f]/50" />
        </div>
      </Card>

      {/* Resumo do dia */}
      <Card className="p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold text-white">{formatNum(totals.calories)}</span>
            <span className="text-sm text-nx-muted">kcal consumidas {kcalGoal ? `de ${formatNum(kcalGoal)} kcal` : ''}</span>
          </div>
          {kcalGoal > 0 && (
            <Badge tone={totals.calories <= kcalGoal ? 'ok' : 'warn'}>
              {totals.calories <= kcalGoal ? `Restam ${formatNum(kcalGoal - totals.calories)} kcal` : `${formatNum(totals.calories - kcalGoal)} kcal acima`}
            </Badge>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <div className="flex justify-between text-xs text-nx-muted mb-1.5"><span>Proteínas</span><span className="font-mono-num text-white">{formatNum(totals.protein, 1)}/{protGoal}g</span></div>
            <ProgressBar value={totals.protein} max={protGoal || 100} />
          </div>
          <div>
            <div className="flex justify-between text-xs text-nx-muted mb-1.5"><span>Carboidratos</span><span className="font-mono-num text-white">{formatNum(totals.carbs, 1)}/{carbGoal}g</span></div>
            <ProgressBar value={totals.carbs} max={carbGoal || 100} color="#60a5fa" />
          </div>
          <div>
            <div className="flex justify-between text-xs text-nx-muted mb-1.5"><span>Gorduras</span><span className="font-mono-num text-white">{formatNum(totals.fat, 1)}/{fatGoal}g</span></div>
            <ProgressBar value={totals.fat} max={fatGoal || 100} color="#f5b942" />
          </div>
          <div>
            <div className="flex justify-between text-xs text-nx-muted mb-1.5"><span>Fibras</span><span className="font-mono-num text-white">{formatNum(totals.fiber, 1)}/{goal?.fiber_g || 30}g</span></div>
            <ProgressBar value={totals.fiber} max={Number(goal?.fiber_g || 30)} color="#4ade80" />
          </div>
        </div>
      </Card>

      {/* Lista de refeições */}
      {dayData.meals.length === 0 ? (
        <EmptyState
          icon={Utensils}
          title="Nenhuma refeição registrada neste dia"
          description="Registre manualmente buscando na base TACO/USDA, escaneie uma foto da refeição com IA ou importe um dia do seu plano alimentar."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setMealModalOpen(true)}><Plus className="w-4 h-4" /> Adicionar primeira refeição</Button>
              <Button variant="secondary" onClick={() => router.push('/plano')}>Ver plano alimentar</Button>
            </div>
          }
        />
      ) : (
        <div className="space-y-4">
          {dayData.meals.map((meal: any) => (
            <Card key={meal.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-nx-border">
                <div className="flex items-start gap-3">
                  {meal.photoUrl && (
                    <img src={meal.photoUrl} alt={meal.meal_label} onClick={() => setPhotoPreview(meal.photoUrl)} className="w-14 h-14 rounded-xl object-cover border border-nx-border cursor-zoom-in" />
                  )}
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">{meal.meal_label}</h3>
                    <p className="text-xs text-nx-muted mt-0.5 font-mono-num">
                      {formatNum(meal.totals.calories)} kcal · P {formatNum(meal.totals.protein, 1)}g · C {formatNum(meal.totals.carbs, 1)}g · G {formatNum(meal.totals.fat, 1)}g
                    </p>
                    {meal.notes && <p className="text-xs text-nx-dim mt-1 italic">{meal.notes}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" loading={busyId === meal.id} onClick={() => setTargetMealForPicker(meal)}>
                    <Plus className="w-3.5 h-3.5" /> Item
                  </Button>
                  <button
                    onClick={() => setDeleteConfirm({ kind: 'meal', id: meal.id, label: meal.meal_label })}
                    className="p-2 rounded-lg text-nx-dim hover:text-[#f25555] hover:bg-[#f25555]/10 transition-colors"
                    title="Excluir refeição"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#19191c]">
                {meal.items.map((it: any) => (
                  <div key={it.id} className="py-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-[180px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm text-white font-medium">{it.food_name}</span>
                          {it.prep_state && <PrepBadge state={it.prep_state} />}
                          {it.source_label && <span className="text-[11px] text-nx-dim">{it.source_label}</span>}
                        </div>
                        <p className="text-xs text-nx-muted mt-1 font-mono-num">
                          {editingItemId === it.id && it.quantity_g > 0 ? (
                            <>
                              <span className="text-[#d4ff3f] font-semibold">{formatNum((it.calories / it.quantity_g) * editingGrams, 0)} kcal</span>
                              {' '}· P {formatNum((it.protein_g / it.quantity_g) * editingGrams, 1)}g · C {formatNum((it.carbs_g / it.quantity_g) * editingGrams, 1)}g · G {formatNum((it.fat_g / it.quantity_g) * editingGrams, 1)}g
                              {it.fiber_g != null ? ` · Fib ${formatNum((it.fiber_g / it.quantity_g) * editingGrams, 1)}g` : ''}
                              <span className="text-[#d4ff3f]/80"> (novo total)</span>
                            </>
                          ) : (
                            <>
                              {formatNum(it.calories, 0)} kcal · P {formatNum(it.protein_g, 1)}g · C {formatNum(it.carbs_g, 1)}g · G {formatNum(it.fat_g, 1)}g
                              {it.fiber_g != null ? ` · Fib ${formatNum(it.fiber_g, 1)}g` : ''}
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {editingItemId !== it.id && (
                          <button
                            onClick={() => beginEditItem(it)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono-num text-white border border-nx-border transition-colors"
                          >
                            {formatNum(it.quantity_g, 0)} g <Edit3 className="w-3 h-3 text-nx-muted" />
                          </button>
                        )}
                        <button
                          onClick={() => setDeleteConfirm({ kind: 'item', id: it.id, label: it.food_name })}
                          className="p-1.5 text-nx-dim hover:text-[#f25555] transition-colors"
                          title="Remover item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {editingItemId === it.id && (
                      <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-nx-border">
                        <PortionQuantity compact food={editFood} portions={editPortions} grams={editingGrams} onGramsChange={setEditingGrams} loading={editPortionsLoading} />
                        <Button size="sm" variant="primary" loading={busyId === it.id} onClick={() => saveEditItem(it)}>OK</Button>
                        <button onClick={() => setEditingItemId(null)} className="p-1.5 text-nx-muted hover:text-white" aria-label="Cancelar edição"><X className="w-4 h-4" /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
          <div className="text-center pt-2">
            <Button variant="outline" onClick={() => setMealModalOpen(true)}><Plus className="w-4 h-4" /> Adicionar nova refeição neste dia</Button>
          </div>
        </div>
      )}

      {/* Gráfico da semana */}
      <Card className="p-5">
        <h3 className="font-display text-base font-semibold text-white mb-1">Consumo calórico — 7 dias até {formatDateBR(date)}</h3>
        <p className="text-xs text-nx-muted mb-3">Dias sem registros aparecem como zero (nenhum consumo fictício é preenchido).</p>
        <CaloriesWeekChart data={series.length ? series : Array.from({ length: 7 }, (_, i) => ({ label: shiftDateStr(date, i - 6).slice(8, 10), calories: 0 }))} goal={kcalGoal} />
      </Card>

      {/* Picker para adicionar item a refeição existente */}
      <FoodPickerModal
        open={Boolean(targetMealForPicker)}
        onClose={() => setTargetMealForPicker(null)}
        onSelect={async (sel) => {
          const meal = targetMealForPicker
          if (meal) await appendToMeal(meal, sel)
        }}
        title={targetMealForPicker ? `Adicionar a: ${targetMealForPicker.meal_label}` : 'Adicionar alimento'}
      />

      {/* Picker para modal nova refeição */}
      <FoodPickerModal
        open={draftPickerOpen}
        onClose={() => setDraftPickerOpen(false)}
        onSelect={(sel) => setDraftItems((prev) => [...prev, { food: sel.food, grams: sel.grams }])}
        title="Escolher alimento para a refeição"
        actionLabel="Adicionar à refeição"
      />

      {/* Modal nova refeição */}
      <Modal open={mealModalOpen} onClose={() => setMealModalOpen(false)} title="Registrar refeição" subtitle={`Data: ${formatDateBR(date)} · Os nutrientes são calculados automaticamente pelo banco.`}>
        <div className="space-y-4">
          <div>
            <label className="nx-label">Tipo de refeição</label>
            <Select value={newMealType} onChange={(e) => setNewMealType(e.target.value)}>
              {MEAL_TYPES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </Select>
          </div>

          <div>
            <label className="nx-label">Alimentos da refeição</label>
            {draftItems.length > 0 && (
              <div className="space-y-2 mb-3">
                {draftItems.map((d, idx) => {
                  const n = scaleNutrients(d.food, d.grams)
                  return (
                    <div key={idx} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-nx-border text-xs">
                      <span className="text-white truncate">{d.food.name} <span className="text-nx-muted font-mono-num">({d.grams}g)</span></span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num text-[#d4ff3f]">{formatNum(n.calories)} kcal</span>
                        <button onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))} className="text-nx-dim hover:text-[#f25555]"><X className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            <Button variant="secondary" size="sm" className="w-full" onClick={() => setDraftPickerOpen(true)}><Plus className="w-3.5 h-3.5" /> Buscar e adicionar alimento</Button>
          </div>

          <div>
            <label className="nx-label">Observações (opcional)</label>
            <Textarea value={newMealNotes} onChange={(e) => setNewMealNotes(e.target.value)} placeholder="Ex: comida caseira, 1 colher de azeite extra..." />
          </div>

          <div className="p-3.5 rounded-xl bg-[#d4ff3f]/[0.06] border border-[#d4ff3f]/20 flex justify-between items-center text-xs">
            <span className="text-nx-muted">Total desta refeição</span>
            <span className="font-mono-num text-white font-semibold">
              {formatNum(draftTotals.calories)} kcal · P {formatNum(draftTotals.protein, 1)}g · C {formatNum(draftTotals.carbs, 1)}g · G {formatNum(draftTotals.fat, 1)}g
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setMealModalOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={savingMeal} onClick={createMeal}>Salvar no diário</Button>
          </div>
        </div>
      </Modal>

      {/* Modal exclusão */}
      <Modal open={Boolean(deleteConfirm)} onClose={() => setDeleteConfirm(null)} title="Confirmar exclusão">
        <p className="text-sm text-nx-muted">Deseja realmente excluir <strong className="text-white">{deleteConfirm?.label}</strong>? Os totais do diário serão recalculados imediatamente.</p>
        <div className="flex justify-end gap-2 mt-6">
          <Button variant="ghost" onClick={() => setDeleteConfirm(null)}>Cancelar</Button>
          <Button variant="danger" onClick={confirmDelete}>Excluir definitivamente</Button>
        </div>
      </Modal>

      {/* Preview da foto */}
      {photoPreview && (
        <div className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4 cursor-pointer" onClick={() => setPhotoPreview(null)}>
          <img src={photoPreview} alt="Foto da refeição" className="max-h-full max-w-full rounded-xl border border-white/20 object-contain" />
        </div>
      )}
    </div>
  )
}
