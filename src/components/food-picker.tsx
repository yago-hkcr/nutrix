'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Search, Plus, Loader2, Globe, Database, AlertCircle, Check, ChevronRight, History, Sparkles } from 'lucide-react'
import { Button, Input, Select, Modal, Badge, PrepBadge, Skeleton, useToast, NumberField } from './ui'
import { apiFetch, formatNum } from '@/lib/client/api'
import { FOOD_CATEGORIES, type FoodItem } from '@/lib/nutrition/types'
import { scaleNutrients } from '@/lib/nutrition/engine'
import { loadLocalRecentFoods, rememberRecentFood, type RecentFoodEntry } from '@/lib/client/recent-foods'

export interface SelectedFoodPortion {
  food: FoodItem
  grams: number
}

export function FoodPickerModal({
  open,
  onClose,
  onSelect,
  title = 'Adicionar alimento',
  actionLabel = 'Confirmar alimento',
}: {
  open: boolean
  onClose: () => void
  onSelect: (selection: SelectedFoodPortion) => void
  title?: string
  actionLabel?: string
}) {
  const { toast } = useToast()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [prepState, setPrepState] = useState('')
  const [tab, setTab] = useState<'local' | 'off' | 'usda'>('local')
  const [items, setItems] = useState<FoodItem[]>([])
  const [loading, setLoading] = useState(false)
  const [liveMessage, setLiveMessage] = useState<string | null>(null)
  const [selected, setSelected] = useState<FoodItem | null>(null)
  const [grams, setGrams] = useState(100)
  const [portions, setPortions] = useState<{ label: string; weight_g: number }[]>([])
  const [loadingPortions, setLoadingPortions] = useState(false)
  const [picking, setPicking] = useState<number | null>(null)
  const [recent, setRecent] = useState<RecentFoodEntry[]>([])
  const firstReq = useRef(0)
  const pickReq = useRef(0)
  const topRef = useRef<HTMLDivElement | null>(null)

  async function runSearch(mode: 'local' | 'off' | 'usda', query = q) {
    const reqId = ++firstReq.current
    setLoading(true)
    setLiveMessage(null)
    try {
      const params = new URLSearchParams({
        q: query,
        category,
        prepState,
        pageSize: '40',
        live: mode === 'local' ? 'none' : mode,
      })
      const res = await apiFetch(`/api/foods/search?${params.toString()}`)
      if (reqId !== firstReq.current) return
      if (mode === 'local') {
        setItems(res.local)
        if (query.trim() && res.totalLocal === 0) {
          setLiveMessage(`Nenhum alimento encontrado para "${query.trim()}" na base local. Tente outro nome (ex.: peixe, frango, arroz) ou use as abas Open Food Facts / USDA acima.`)
        }
      } else {
        setItems(res.external || [])
        if (res.liveErrors?.length) {
          setLiveMessage(res.liveErrors.map((e: any) => `${e.provider}: ${e.message}`).join(' · '))
        } else if (res.external.length === 0) {
          setLiveMessage('Nenhum produto encontrado para essa consulta na fonte externa. Tente palavras-chave mais simples.')
        }
      }
    } catch (err: any) {
      toast(err.message || 'Erro ao buscar alimentos.', 'error')
    } finally {
      if (reqId === firstReq.current) setLoading(false)
    }
  }

  // Carrega os alimentos recentes (locais + histórico real do diário no servidor)
  useEffect(() => {
    if (!open) return
    let alive = true
    const local = loadLocalRecentFoods()
    setRecent(local)
    apiFetch('/api/foods/recent?limit=10')
      .then((res) => {
        if (!alive) return
        const server: RecentFoodEntry[] = (res.recent || []).map((r: any) => ({ food: r.food, grams: Number(r.grams) || 100, at: 0 }))
        // Locais (com a última quantidade escolhida neste aparelho) têm prioridade; completa com o histórico do diário
        const ids = new Set(local.map((e) => e.food.id))
        setRecent([...local, ...server.filter((s) => !ids.has(s.food.id))].slice(0, 12))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    setSelected(null)
    setPicking(null)
    setLiveMessage(null)
    const timer = setTimeout(() => runSearch('local', q), 160)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, q, category, prepState, tab])

  // Ao escolher um alimento, volta ao topo do modal (no celular o conteúdo podia ficar rolado no meio da tela)
  useEffect(() => {
    if (!selected) return
    const t = setTimeout(() => topRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' }), 30)
    return () => clearTimeout(t)
  }, [selected])

  async function pickFood(food: FoodItem, gramsOverride?: number) {
    if (picking === food.id) return
    setPicking(food.id)
    const reqId = ++pickReq.current
    setSelected(food)
    setGrams(gramsOverride && gramsOverride > 0 ? gramsOverride : food.unit_weight_g || food.serving_size_g || 100)
    setPortions([])
    setLoadingPortions(true)
    try {
      const res = await apiFetch(`/api/foods/${food.id}`)
      if (reqId === pickReq.current) setPortions(res.portions || [])
    } catch {
      if (reqId === pickReq.current) setPortions([])
    } finally {
      if (reqId === pickReq.current) {
        setLoadingPortions(false)
        setPicking(null)
      }
    }
  }

  function confirmSelection() {
    if (!selected || !grams || grams <= 0) return
    setRecent(rememberRecentFood(selected, grams))
    onSelect({ food: selected, grams })
    onClose()
  }

  const preview = selected ? scaleNutrients(selected, grams || 0) : null
  const quickPortions = selected
    ? [
        ...portions.map((p) => ({ label: p.label, weight_g: p.weight_g })),
        ...(selected.unit_weight_g && !portions.some((p) => p.weight_g === selected.unit_weight_g)
          ? [{ label: '1 unidade média', weight_g: selected.unit_weight_g }]
          : []),
      ].filter((p, i, arr) => arr.findIndex((x) => x.weight_g === p.weight_g) === i).slice(0, 8)
    : []
  const showRecent = !q.trim() && !category && !prepState && tab === 'local' && recent.length > 0
  const searching = loading && items.length === 0

  return (
    <Modal open={open} onClose={onClose} title={title} subtitle="Valores por 100 g calculados pelo motor NUTRIX a partir de fontes reais." wide>
      {!selected ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setTab('local')
                runSearch('local', q)
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${tab === 'local' ? 'bg-[#d4ff3f]/10 text-[#d4ff3f] border-[#d4ff3f]/30' : 'border-nx-border text-nx-muted hover:text-white'}`}
            >
              <Database className="w-3.5 h-3.5" /> Base local (PT-BR)
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('off')
                runSearch('off', q)
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${tab === 'off' ? 'bg-[#d4ff3f]/10 text-[#d4ff3f] border-[#d4ff3f]/30' : 'border-nx-border text-nx-muted hover:text-white'}`}
            >
              <Globe className="w-3.5 h-3.5" /> Open Food Facts (Brasil)
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('usda')
                runSearch('usda', q)
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${tab === 'usda' ? 'bg-[#d4ff3f]/10 text-[#d4ff3f] border-[#d4ff3f]/30' : 'border-nx-border text-nx-muted hover:text-white'}`}
            >
              <Globe className="w-3.5 h-3.5" /> USDA (traduzido)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <div className="relative md:col-span-2">
              <Search className="w-4 h-4 text-nx-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar: ov, frango, pão, arroz..."
                className="pl-10 pr-10"
                autoFocus
                autoComplete="off"
                enterKeyHint="search"
              />
              {loading && items.length > 0 && (
                <Loader2 className="w-4 h-4 animate-spin text-[#d4ff3f] absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>
            <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filtrar por categoria">
              <option value="">Todas as categorias</option>
              {FOOD_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
            <Select value={prepState} onChange={(e) => setPrepState(e.target.value)} aria-label="Filtrar por preparo">
              <option value="">Qualquer preparo</option>
              <option value="raw">Cru</option>
              <option value="cooked">Cozido</option>
              <option value="baked">Assado</option>
              <option value="fried">Frito</option>
              <option value="processed">Industrializado</option>
              <option value="dry">Seco / em pó</option>
            </Select>
          </div>

          {q.trim().length > 0 && (
            <p className="text-[11px] text-nx-dim flex items-center gap-1.5 -mt-1">
              <Sparkles className="w-3 h-3 text-[#d4ff3f]" /> Busca inteligente: os resultados aparecem enquanto você digita, com acentos, sinônimos e erros de digitação tolerados.
            </p>
          )}

          {liveMessage && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-nx-border text-xs text-nx-muted">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#f5b942] mt-0.5" />
              <p>{liveMessage}</p>
            </div>
          )}

          {showRecent && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-nx-muted flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#d4ff3f]" /> Recentes
                </h4>
                <span className="text-[10px] text-nx-dim">toque para adicionar de novo em outra refeição</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {recent.slice(0, 8).map((r) => (
                  <button
                    type="button"
                    key={r.food.id}
                    onClick={() => pickFood(r.food, r.grams)}
                    aria-busy={picking === r.food.id}
                    className="w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl border border-[#d4ff3f]/15 bg-[#d4ff3f]/[0.03] hover:bg-[#d4ff3f]/[0.07] active:bg-[#d4ff3f]/[0.1] cursor-pointer transition-all"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white break-words leading-snug">{r.food.name}</div>
                      <div className="text-[11px] text-nx-muted mt-0.5 font-mono-num">
                        {formatNum(r.grams, 0)} g · {formatNum((r.food.calories_100g || 0) * (r.grams / 100))} kcal
                      </div>
                    </div>
                    {picking === r.food.id ? <Loader2 className="w-4 h-4 animate-spin text-[#d4ff3f] shrink-0" /> : <Plus className="w-4 h-4 text-[#d4ff3f] shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {searching ? (
            <div className="space-y-2.5">{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-20" />)}</div>
          ) : items.length === 0 ? (
            <p className="text-sm text-nx-muted text-center py-10">
              {q.trim() ? 'Nenhum resultado — tente outra palavra ou verifique a grafia.' : 'Digite um alimento para pesquisar ou ajuste os filtros.'}
            </p>
          ) : (
            <>
              <p className="text-[11px] text-nx-dim">
                {items.length} alimento(s){q.trim() ? ` para “${q.trim()}”` : ''} — toque para escolher e definir a quantidade
              </p>
              <div className={`space-y-2 max-h-[48dvh] sm:max-h-[46vh] overflow-y-auto pr-1 -mx-1 px-1 transition-opacity ${loading ? 'opacity-60' : 'opacity-100'}`}>
                {items.map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    onClick={() => pickFood(f)}
                    aria-busy={picking === f.id}
                    className="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-xl border border-nx-border bg-white/[0.015] hover:bg-white/[0.04] hover:border-[#3a3a40] active:bg-white/[0.08] active:border-[#d4ff3f]/50 cursor-pointer transition-all"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-white break-words leading-snug">{f.name}</span>
                        <PrepBadge state={f.prep_state} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-nx-muted">
                        <Badge>{f.source_code}</Badge>
                        {f.brand && <span className="text-white/70">{f.brand}</span>}
                        <span className="font-mono-num">P {formatNum(f.protein_100g, 1)}g · C {formatNum(f.carbs_100g, 1)}g · G {formatNum(f.fat_100g, 1)}g</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 flex items-center gap-2">
                      <div>
                        <div className="font-mono-num text-base font-semibold text-[#d4ff3f]">{formatNum(f.calories_100g)}</div>
                        <div className="text-[10px] text-nx-dim">kcal/100g</div>
                      </div>
                      {picking === f.id ? <Loader2 className="w-4 h-4 animate-spin text-[#d4ff3f]" /> : <ChevronRight className="w-4 h-4 text-nx-dim" />}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div ref={topRef} className="space-y-5">
          <div className="p-4 rounded-xl bg-white/[0.03] border border-nx-border">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h4 className="font-medium text-white break-words">{selected.name}</h4>
              <PrepBadge state={selected.prep_state} />
              <Badge tone="accent">{selected.source_code}</Badge>
            </div>
            <p className="text-xs text-nx-muted">Fonte: {selected.reference_label || selected.source_code}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="nx-label">Quantidade em gramas (g)</label>
              <NumberField inputMode="decimal" min={1} max={5000} value={grams} onValueChange={setGrams} />
            </div>
            <div>
              <label className="nx-label">Ou toque em uma porção conhecida</label>
              {loadingPortions ? (
                <div className="flex gap-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-9 flex-1 rounded-xl" />)}</div>
              ) : quickPortions.length ? (
                <div className="flex flex-wrap gap-2">
                  {quickPortions.map((p) => {
                    const active = Math.abs(grams - p.weight_g) < 0.01
                    return (
                      <button
                        key={`${p.label}-${p.weight_g}`}
                        type="button"
                        onClick={() => setGrams(p.weight_g)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all active:scale-[0.98] ${active ? 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f] font-semibold' : 'border-nx-border text-nx-muted hover:text-white hover:border-white/20'}`}
                      >
                        {active && <Check className="w-3.5 h-3.5" />}
                        {p.label} <span className="opacity-70">({formatNum(p.weight_g)} g)</span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <p className="text-xs text-nx-muted pt-2">Sem porções cadastradas — informe a quantidade em gramas.</p>
              )}
            </div>
          </div>

          {preview && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-[#d4ff3f]/[0.07] border border-[#d4ff3f]/20 text-center">
                <div className="text-[11px] text-nx-muted uppercase tracking-wider">Calorias</div>
                <div className="font-mono-num text-xl font-semibold text-[#d4ff3f] mt-1">{formatNum(preview.calories)}</div>
                <div className="text-[11px] text-nx-muted">kcal</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-nx-border text-center">
                <div className="text-[11px] text-nx-muted uppercase tracking-wider">Proteína</div>
                <div className="font-mono-num text-xl font-semibold text-white mt-1">{formatNum(preview.protein, 1)}</div>
                <div className="text-[11px] text-nx-muted">g</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-nx-border text-center">
                <div className="text-[11px] text-nx-muted uppercase tracking-wider">Carboidrato</div>
                <div className="font-mono-num text-xl font-semibold text-white mt-1">{formatNum(preview.carbs, 1)}</div>
                <div className="text-[11px] text-nx-muted">g</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-nx-border text-center">
                <div className="text-[11px] text-nx-muted uppercase tracking-wider">Gordura</div>
                <div className="font-mono-num text-xl font-semibold text-white mt-1">{formatNum(preview.fat, 1)}</div>
                <div className="text-[11px] text-nx-muted">g</div>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setSelected(null)}>Voltar à lista</Button>
            <Button variant="primary" disabled={!grams || grams <= 0} onClick={confirmSelection}>
              <Plus className="w-4 h-4" /> {actionLabel}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

export { Loader2 }
