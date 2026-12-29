'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Apple, Barcode, Database, Flag, Globe, Plus, Search } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Input, Modal, PrepBadge, Select, Skeleton, Textarea, useToast } from '@/components/ui'
import { apiFetch, formatNum, todayLocalStr } from '@/lib/client/api'
import { FOOD_CATEGORIES, MEAL_TYPES, type FoodItem } from '@/lib/nutrition/types'
import { scaleNutrients } from '@/lib/nutrition/engine'

export default function FoodsPage() {
  const { toast } = useToast()
  const router = useRouter()

  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [prepState, setPrepState] = useState('')
  const [source, setSource] = useState('')
  const [minProtein, setMinProtein] = useState('')
  const [maxCalories, setMaxCalories] = useState('')
  const [showFilters, setShowFilters] = useState(false)

  const [localItems, setLocalItems] = useState<FoodItem[]>([])
  const [externalItems, setExternalItems] = useState<FoodItem[]>([])
  const [totalLocal, setTotalLocal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [liveLoading, setLiveLoading] = useState<'off' | 'usda' | null>(null)
  const [liveErrors, setLiveErrors] = useState<{ provider: string; message: string }[]>([])
  const [translatedQuery, setTranslatedQuery] = useState<string | null>(null)

  // Detalhes
  const [detail, setDetail] = useState<{ food: FoodItem; portions: any[]; nutrients: any[]; similar: any[] } | null>(null)

  // Adicionar ao diário
  const [logFood, setLogFood] = useState<FoodItem | null>(null)
  const [logGrams, setLogGrams] = useState(100)
  const [logPortions, setLogPortions] = useState<any[]>([])
  const [logMeal, setLogMeal] = useState('lunch')
  const [logDate, setLogDate] = useState(todayLocalStr())
  const [logging, setLogging] = useState(false)

  // Criar alimento customizado
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({ name: '', brand: '', barcode: '', category: 'processed', prepState: 'processed', calories: '', protein: '', carbs: '', fat: '', fiber: '', unitWeightG: '' })
  const [creating, setCreating] = useState(false)
  const [duplicatesFound, setDuplicatesFound] = useState<FoodItem[]>([])
  const [allowDuplicate, setAllowDuplicate] = useState(false)

  // Correção
  const [corrFood, setCorrFood] = useState<FoodItem | null>(null)
  const [corrType, setCorrType] = useState('incorrect_nutrition')
  const [corrDetails, setCorrDetails] = useState('')
  const [sendingCorr, setSendingCorr] = useState(false)

  const runSearch = useCallback(async (targetPage = 1, append = false) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        q,
        category,
        prepState,
        source,
        page: String(targetPage),
        pageSize: '24',
        live: 'none',
      })
      if (minProtein) params.set('minProtein', minProtein)
      if (maxCalories) params.set('maxCalories', maxCalories)
      const res = await apiFetch(`/api/foods/search?${params.toString()}`)
      setLocalItems((prev) => (append ? [...prev, ...res.local.filter((n: FoodItem) => !prev.some((p) => p.id === n.id))] : res.local))
      setTotalLocal(res.totalLocal)
      setPage(targetPage)
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [q, category, prepState, source, minProtein, maxCalories, toast])

  useEffect(() => {
    const t = setTimeout(() => runSearch(1, false), 300)
    return () => clearTimeout(t)
  }, [runSearch])

  async function runLiveSearch(kind: 'off' | 'usda') {
    if (q.trim().length < 2) {
      toast('Digite um termo de busca (mínimo 2 letras) antes de consultar fontes externas.', 'info')
      return
    }
    setLiveLoading(kind)
    setLiveErrors([])
    try {
      const res = await apiFetch(`/api/foods/search?q=${encodeURIComponent(q)}&live=${kind}`)
      setExternalItems(res.external || [])
      setLiveErrors(res.liveErrors || [])
      setTranslatedQuery(res.translatedQuery || null)
      // Atualiza base local pois itens externos são salvos em cache persistente no banco
      runSearch(1, false)
      if (!res.liveErrors?.length) {
        toast(`${res.external.length} itens encontrados na ${kind === 'off' ? 'Open Food Facts' : 'USDA'} e salvos no banco.`, 'success')
      }
    } catch (err: any) {
      setLiveErrors([{ provider: kind.toUpperCase(), message: err.message }])
    } finally {
      setLiveLoading(null)
    }
  }

  async function openDetail(food: FoodItem) {
    try {
      const res = await apiFetch(`/api/foods/${food.id}`)
      setDetail(res)
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  async function openLogFood(food: FoodItem) {
    setLogFood(food)
    setLogGrams(food.unit_weight_g || food.serving_size_g || 100)
    setLogPortions([])
    try {
      const res = await apiFetch(`/api/foods/${food.id}`)
      setLogPortions(res.portions || [])
    } catch {}
  }

  async function confirmLogFood() {
    setLogging(true)
    try {
      await apiFetch('/api/diary', {
        method: 'POST',
        body: JSON.stringify({
          entryDate: logDate,
          mealType: logMeal,
          items: [{ foodId: logFood!.id, quantityG: logGrams }],
        }),
      })
      toast(`${logFood!.name} registrado no diário!`, 'success')
      setLogFood(null)
      router.refresh()
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setLogging(false)
    }
  }

  async function submitCustomFood() {
    setCreating(true)
    try {
      const res = await apiFetch('/api/foods', {
        method: 'POST',
        body: JSON.stringify({
          ...createForm,
          calories: Number(createForm.calories),
          protein: Number(createForm.protein),
          carbs: Number(createForm.carbs),
          fat: Number(createForm.fat),
          fiber: createForm.fiber ? Number(createForm.fiber) : undefined,
          unitWeightG: createForm.unitWeightG ? Number(createForm.unitWeightG) : undefined,
          allowDuplicate,
        }),
      })
      toast(`Alimento "${createForm.name}" cadastrado com sucesso!`, 'success')
      setCreateOpen(false)
      setDuplicatesFound([])
      setAllowDuplicate(false)
      setCreateForm({ name: '', brand: '', barcode: '', category: 'processed', prepState: 'processed', calories: '', protein: '', carbs: '', fat: '', fiber: '', unitWeightG: '' })
      runSearch(1, false)
      openLogFood(res.food)
    } catch (err: any) {
      if (err.code === 'DUPLICATE_CANDIDATES') {
        setDuplicatesFound(err.data?.candidates || [])
        toast('Encontramos alimentos possivelmente duplicados. Verifique abaixo.', 'info')
      } else {
        toast(err.message, 'error')
      }
    } finally {
      setCreating(false)
    }
  }

  async function submitCorrection() {
    setSendingCorr(true)
    try {
      await apiFetch('/api/foods/corrections', {
        method: 'POST',
        body: JSON.stringify({ foodId: corrFood!.id, issueType: corrType, details: corrDetails }),
      })
      toast('Correção enviada para análise. Obrigado por contribuir com a precisão dos dados!', 'success')
      setCorrFood(null)
      setCorrDetails('')
    } catch (err: any) {
      toast(err.message, 'error')
    } finally {
      setSendingCorr(false)
    }
  }

  const mergedExternal = externalItems.filter((f, idx, arr) => arr.findIndex((x) => x.id === f.id) === idx)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Banco mundial de alimentos</h1>
          <p className="text-sm text-nx-muted mt-1">TACO, TBCA (importação oficial CSV), USDA FoodData Central, rótulos de fabricantes (energéticos, salgadinhos, fast food, chocolates…), Open Food Facts e seus próprios alimentos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => router.push('/scanner?tab=barcode')}><Barcode className="w-4 h-4" /> Código de barras</Button>
          <Button variant="primary" onClick={() => { setCreateOpen(true); setDuplicatesFound([]) }}><Plus className="w-4 h-4" /> Cadastrar alimento</Button>
        </div>
      </div>

      {/* Busca e filtros */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-nx-muted absolute left-4 top-1/2 -translate-y-1/2" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquise nome, marca, código de barras ou sinônimo (ex: aipim, pão de sal)..." className="pl-11" />
          </div>
          <Button variant="secondary" onClick={() => setShowFilters(!showFilters)}>Filtros avançados</Button>
          <Button variant="outline" loading={liveLoading === 'off'} onClick={() => runLiveSearch('off')}>
            <Globe className="w-4 h-4 text-[#4ade80]" /> Buscar OFF (grátis)
          </Button>
          <Button variant="outline" loading={liveLoading === 'usda'} onClick={() => runLiveSearch('usda')}>
            <Database className="w-4 h-4 text-[#60a5fa]" /> Buscar USDA
          </Button>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-nx-border">
            <div>
              <label className="nx-label">Categoria</label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Todas</option>
                {FOOD_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
            </div>
            <div>
              <label className="nx-label">Estado de preparo</label>
              <Select value={prepState} onChange={(e) => setPrepState(e.target.value)}>
                <option value="">Todos</option>
                <option value="raw">Cru</option>
                <option value="cooked">Cozido</option>
                <option value="baked">Assado</option>
                <option value="fried">Frito</option>
                <option value="processed">Industrializado</option>
                <option value="dry">Seco / em pó</option>
              </Select>
            </div>
            <div>
              <label className="nx-label">Fonte</label>
              <Select value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="">Todas as fontes</option>
                <option value="TACO">TACO (Brasil)</option>
                <option value="TBCA">TBCA</option>
                <option value="USDA">USDA</option>
                <option value="LABEL">Rótulos de fabricantes</option>
                <option value="OFF">Open Food Facts</option>
                <option value="CUSTOM">Personalizados</option>
              </Select>
            </div>
            <div>
              <label className="nx-label">Proteína mínima (g/100g)</label>
              <Input type="number" placeholder="Ex: 20" value={minProtein} onChange={(e) => setMinProtein(e.target.value)} />
            </div>
            <div>
              <label className="nx-label">Calorias máx (kcal/100g)</label>
              <Input type="number" placeholder="Ex: 200" value={maxCalories} onChange={(e) => setMaxCalories(e.target.value)} />
            </div>
          </div>
        )}

        {translatedQuery && (
          <p className="text-[11px] text-nx-dim">Consulta enviada à USDA (tradução automática): <span className="text-nx-muted font-mono-num">"{translatedQuery}"</span></p>
        )}

        {liveErrors.map((e, i) => (
          <div key={i} className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#f5b942]/[0.06] border border-[#f5b942]/25 text-xs text-[#f5dfab] leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#f5b942] mt-0.5" />
            <p><strong>{e.provider}:</strong> {e.message}</p>
          </div>
        ))}
      </Card>

      {/* Resultados da base local */}
      <div>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-3">
          <h2 className="text-sm font-semibold text-white">Resultados na base ({formatNum(totalLocal)} encontrados)</h2>
          <span className="text-[11px] text-nx-dim">Busca tolerante a erros, acentos e sinônimos regionais</span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-44 rounded-card" />)}</div>
        ) : localItems.length === 0 ? (
          <EmptyState icon={Apple} title="Nenhum alimento na base corresponde ao filtro" description="Tente buscar na Open Food Facts (gratuita e sem chave) acima, limpe os filtros avançados ou cadastre o alimento pelo rótulo." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {localItems.map((f) => (
              <FoodCard key={f.id} food={f} onDetail={() => openDetail(f)} onLog={() => openLogFood(f)} />
            ))}
          </div>
        )}

        {localItems.length < totalLocal && (
          <div className="text-center mt-6">
            <Button variant="secondary" loading={loading} onClick={() => runSearch(page + 1, true)}>Carregar mais alimentos ({totalLocal - localItems.length} restantes)</Button>
          </div>
        )}
      </div>

      {/* Resultados externos carregados */}
      {mergedExternal.length > 0 && (
        <div className="pt-4 border-t border-nx-border">
          <h2 className="text-sm font-semibold text-white mb-1">Resultados adicionados da consulta externa ({mergedExternal.length})</h2>
          <p className="text-xs text-nx-muted mb-4">Estes itens foram consultados na API oficial e salvos em cache persistente no seu banco.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {mergedExternal.map((f) => (
              <FoodCard key={`ext-${f.id}`} food={f} onDetail={() => openDetail(f)} onLog={() => openLogFood(f)} />
            ))}
          </div>
        </div>
      )}

      {/* Drawer/Modal detalhes */}
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.food.name || 'Alimento'} subtitle={detail?.food.international_name || undefined} wide>
        {detail && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">{detail.food.source_code}</Badge>
              <PrepBadge state={detail.food.prep_state} />
              {detail.food.brand && <Badge>{detail.food.brand}</Badge>}
              {detail.food.barcode && <span className="text-xs text-nx-muted font-mono-num">EAN: {detail.food.barcode}</span>}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-[#d4ff3f]/[0.07] border border-[#d4ff3f]/20 text-center">
                <div className="text-[10px] uppercase text-nx-muted">Energia / 100g</div>
                <div className="font-mono-num text-2xl font-bold text-[#d4ff3f] mt-1">{formatNum(detail.food.calories_100g)}</div>
                <div className="text-[10px] text-nx-dim">kcal</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-nx-border text-center">
                <div className="text-[10px] uppercase text-nx-muted">Proteína / 100g</div>
                <div className="font-mono-num text-xl font-semibold text-white mt-1">{formatNum(detail.food.protein_100g, 1)} g</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-nx-border text-center">
                <div className="text-[10px] uppercase text-nx-muted">Carboidrato / 100g</div>
                <div className="font-mono-num text-xl font-semibold text-white mt-1">{formatNum(detail.food.carbs_100g, 1)} g</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-nx-border text-center">
                <div className="text-[10px] uppercase text-nx-muted">Gordura / 100g</div>
                <div className="font-mono-num text-xl font-semibold text-white mt-1">{formatNum(detail.food.fat_100g, 1)} g</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border flex justify-between"><span className="text-nx-muted">Fibras (100g)</span><span className="font-mono-num text-white">{detail.food.fiber_100g != null ? `${detail.food.fiber_100g} g` : 'Não informado'}</span></div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border flex justify-between"><span className="text-nx-muted">Açúcares (100g)</span><span className="font-mono-num text-white">{detail.food.sugars_100g != null ? `${detail.food.sugars_100g} g` : 'Não informado'}</span></div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border flex justify-between"><span className="text-nx-muted">Gordura saturada</span><span className="font-mono-num text-white">{detail.food.saturated_fat_100g != null ? `${detail.food.saturated_fat_100g} g` : 'Não informado'}</span></div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border flex justify-between"><span className="text-nx-muted">Sódio</span><span className="font-mono-num text-white">{detail.food.sodium_mg_100g != null ? `${detail.food.sodium_mg_100g} mg` : 'Não informado'}</span></div>
            </div>

            {detail.nutrients?.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-nx-muted mb-2">Vitaminas e minerais (por 100g)</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {detail.nutrients.map((n, i) => (
                    <div key={i} className="p-2.5 rounded-lg bg-white/[0.02] border border-nx-border flex justify-between"><span className="text-nx-muted">{n.name}</span><span className="font-mono-num text-white">{n.amount} {n.unit}</span></div>
                  ))}
                </div>
              </div>
            )}

            {detail.portions?.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-nx-muted mb-2">Porções de referência conhecidas</h4>
                <div className="flex flex-wrap gap-2">
                  {detail.portions.map((p) => (
                    <span key={p.id} className="nx-chip text-white">{p.label}: <strong className="font-mono-num ml-1">{p.weight_g} g</strong></span>
                  ))}
                </div>
              </div>
            )}

            {detail.food.prep_state === 'raw' && (
              <p className="text-xs text-[#60a5fa] bg-[#60a5fa]/[0.06] p-3 rounded-xl border border-[#60a5fa]/20">
                Este é o valor nutricional de alimento CRU. Alimentos cozidos absorvem água (grãos) ou perdem água (carnes), alterando a concentração por 100 g. Confira o estado de preparo antes de registrar.
              </p>
            )}

            <div className="p-3 rounded-xl bg-white/[0.02] border border-nx-border text-xs text-nx-muted">
              <strong className="text-white block mb-0.5">Origem e licença:</strong> {detail.food.reference_label || detail.food.source_code}
            </div>

            {detail.similar?.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-nx-muted mb-2">Alimentos semelhantes</h4>
                <div className="space-y-1.5">
                  {detail.similar.slice(0, 3).map((s) => (
                    <button key={s.food.id} onClick={() => openDetail(s.food)} className="w-full flex justify-between items-center p-2.5 rounded-lg bg-white/[0.02] hover:bg-white/[0.05] text-xs text-left">
                      <span className="text-white">{s.food.name}</span>
                      <span className="text-nx-muted font-mono-num">{s.food.calories_100g} kcal/100g</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-2 pt-3 border-t border-nx-border">
              <Button variant="ghost" size="sm" onClick={() => { setCorrFood(detail.food); setDetail(null) }}><Flag className="w-3.5 h-3.5" /> Reportar correção / duplicado</Button>
              <Button variant="primary" onClick={() => { const f = detail.food; setDetail(null); openLogFood(f) }}><Plus className="w-4 h-4" /> Registrar no diário</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal registrar no diário */}
      <Modal open={Boolean(logFood)} onClose={() => setLogFood(null)} title={`Registrar: ${logFood?.name}`} subtitle={`Fonte: ${logFood?.source_code} · ${logFood?.prep_state ? 'Preparo: ' + logFood.prep_state : ''}`}>
        {logFood && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="nx-label">Quantidade (g)</label>
                <Input type="number" min={1} value={logGrams} onChange={(e) => setLogGrams(Number(e.target.value))} />
              </div>
              <div>
                <label className="nx-label">Porção rápida</label>
                <Select value="" onChange={(e) => e.target.value && setLogGrams(Number(e.target.value))}>
                  <option value="">Selecionar...</option>
                  {logPortions.map((p) => <option key={p.id} value={p.weight_g}>{p.label} ({p.weight_g}g)</option>)}
                </Select>
              </div>
              <div>
                <label className="nx-label">Refeição</label>
                <Select value={logMeal} onChange={(e) => setLogMeal(e.target.value)}>
                  {MEAL_TYPES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </Select>
              </div>
              <div>
                <label className="nx-label">Data</label>
                <Input type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
              </div>
            </div>
            {(() => {
              const n = scaleNutrients(logFood, logGrams)
              return (
                <div className="p-3.5 rounded-xl bg-[#d4ff3f]/[0.06] border border-[#d4ff3f]/20 text-xs font-mono-num flex justify-between text-white">
                  <span>{formatNum(n.calories)} kcal</span>
                  <span>P {formatNum(n.protein, 1)}g · C {formatNum(n.carbs, 1)}g · G {formatNum(n.fat, 1)}g</span>
                </div>
              )
            })()}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setLogFood(null)}>Cancelar</Button>
              <Button variant="primary" loading={logging} onClick={confirmLogFood}>Salvar no diário</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal cadastro custom */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Cadastrar novo alimento" subtitle="Preencha exatamente os dados por 100 g do rótulo ou fonte oficial." wide>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="nx-label">Nome do alimento *</label>
              <Input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="Ex: Whey Protein Concentrado Chocolate" />
            </div>
            <div>
              <label className="nx-label">Marca (opcional)</label>
              <Input value={createForm.brand} onChange={(e) => setCreateForm({ ...createForm, brand: e.target.value })} placeholder="Marca do fabricante" />
            </div>
            <div>
              <label className="nx-label">Categoria</label>
              <Select value={createForm.category} onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })}>
                {FOOD_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
            </div>
            <div>
              <label className="nx-label">Estado de preparo *</label>
              <Select value={createForm.prepState} onChange={(e) => setCreateForm({ ...createForm, prepState: e.target.value })}>
                <option value="raw">Cru</option>
                <option value="cooked">Cozido</option>
                <option value="baked">Assado</option>
                <option value="fried">Frito</option>
                <option value="processed">Industrializado</option>
                <option value="prepared">Preparado</option>
                <option value="dry">Seco / em pó</option>
              </Select>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-white/[0.02] border border-nx-border">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-nx-muted mb-3">Composição por 100 g</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><label className="nx-label">Calorias (kcal) *</label><Input type="number" step="0.1" value={createForm.calories} onChange={(e) => setCreateForm({ ...createForm, calories: e.target.value })} /></div>
              <div><label className="nx-label">Proteínas (g) *</label><Input type="number" step="0.1" value={createForm.protein} onChange={(e) => setCreateForm({ ...createForm, protein: e.target.value })} /></div>
              <div><label className="nx-label">Carboidratos (g) *</label><Input type="number" step="0.1" value={createForm.carbs} onChange={(e) => setCreateForm({ ...createForm, carbs: e.target.value })} /></div>
              <div><label className="nx-label">Gorduras (g) *</label><Input type="number" step="0.1" value={createForm.fat} onChange={(e) => setCreateForm({ ...createForm, fat: e.target.value })} /></div>
              <div><label className="nx-label">Fibras (g)</label><Input type="number" step="0.1" value={createForm.fiber} onChange={(e) => setCreateForm({ ...createForm, fiber: e.target.value })} /></div>
              <div><label className="nx-label">Código de barras</label><Input value={createForm.barcode} onChange={(e) => setCreateForm({ ...createForm, barcode: e.target.value.replace(/\D/g, '') })} /></div>
              <div><label className="nx-label">Peso por unidade (g)</label><Input type="number" value={createForm.unitWeightG} onChange={(e) => setCreateForm({ ...createForm, unitWeightG: e.target.value })} /></div>
            </div>
          </div>

          {duplicatesFound.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#f5b942]/[0.07] border border-[#f5b942]/25 space-y-2">
              <p className="text-xs font-semibold text-[#f5b942]">Possíveis duplicidades encontradas:</p>
              {duplicatesFound.map((d) => (
                <div key={d.id} className="text-xs text-nx-muted flex justify-between">
                  <span className="text-white">{d.name}</span>
                  <span>{d.calories_100g} kcal/100g ({d.source_code})</span>
                </div>
              ))}
              <label className="flex items-center gap-2 text-xs text-white pt-2 cursor-pointer">
                <input type="checkbox" checked={allowDuplicate} onChange={(e) => setAllowDuplicate(e.target.checked)} className="accent-[#d4ff3f]" />
                Entendo a diferença (ex: marca/tamanho diferente) e desejo criar mesmo assim
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={creating} onClick={submitCustomFood}>Salvar alimento</Button>
          </div>
        </div>
      </Modal>

      {/* Modal correção */}
      <Modal open={Boolean(corrFood)} onClose={() => setCorrFood(null)} title="Reportar correção de dados" subtitle={corrFood?.name}>
        <div className="space-y-4">
          <div>
            <label className="nx-label">Tipo de problema</label>
            <Select value={corrType} onChange={(e) => setCorrType(e.target.value)}>
              <option value="incorrect_nutrition">Valores nutricionais incorretos</option>
              <option value="wrong_prep_state">Estado de preparo incorreto (cru vs cozido)</option>
              <option value="duplicate">Alimento duplicado</option>
              <option value="outdated_label">Rótulo desatualizado</option>
              <option value="other">Outro</option>
            </Select>
          </div>
          <div>
            <label className="nx-label">Descreva a correção com referência (rótulo, fonte oficial)</label>
            <Textarea value={corrDetails} onChange={(e) => setCorrDetails(e.target.value)} placeholder="Ex: Rótulo do fabricante indica 390 kcal por 100g, não 450..." />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCorrFood(null)}>Cancelar</Button>
            <Button variant="primary" loading={sendingCorr} onClick={submitCorrection}>Enviar para curadoria</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

function FoodCard({ food, onDetail, onLog }: { food: FoodItem; onDetail: () => void; onLog: () => void }) {
  return (
    <Card className="p-4 flex flex-col justify-between hover:border-[#35353d] transition-all">
      <div>
        <div className="flex items-start justify-between gap-2">
          <h3 onClick={onDetail} className="text-sm font-semibold text-white cursor-pointer hover:text-[#d4ff3f] transition-colors line-clamp-2 leading-snug flex-1">{food.name}</h3>
          <div className="text-right shrink-0">
            <div className="font-mono-num text-lg font-bold text-[#d4ff3f] leading-none">{formatNum(food.calories_100g)}</div>
            <div className="text-[10px] text-nx-dim mt-0.5">kcal/100g</div>
          </div>
        </div>
        {food.brand && <p className="text-xs text-nx-dim mt-1 truncate">{food.brand}</p>}
        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          <Badge>{food.source_code}</Badge>
          <PrepBadge state={food.prep_state} />
        </div>
        <div className="mt-3 pt-3 border-t border-nx-border grid grid-cols-3 text-center text-xs font-mono-num">
          <div><span className="block text-[10px] font-sans text-nx-dim">Prot</span><span className="text-white">{formatNum(food.protein_100g, 1)}g</span></div>
          <div><span className="block text-[10px] font-sans text-nx-dim">Carb</span><span className="text-white">{formatNum(food.carbs_100g, 1)}g</span></div>
          <div><span className="block text-[10px] font-sans text-nx-dim">Gord</span><span className="text-white">{formatNum(food.fat_100g, 1)}g</span></div>
        </div>
      </div>
      <div className="flex gap-2 mt-4">
        <Button size="sm" variant="ghost" className="flex-1" onClick={onDetail}>Detalhes</Button>
        <Button size="sm" variant="secondary" className="flex-1" onClick={onLog}><Plus className="w-3.5 h-3.5" /> Diário</Button>
      </div>
    </Card>
  )
}
