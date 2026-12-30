'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { Calculator, CheckCircle2, Info, Plus, Save, Sparkles, Trash2, UtensilsCrossed, X } from 'lucide-react'
import { Badge, Button, Card, Input, NumberField, Select, TabBar, useToast } from '@/components/ui'
import { FoodPickerModal, type SelectedFoodPortion } from '@/components/food-picker'
import { PortionQuantity } from '@/components/portion-quantity'
import { apiFetch, formatNum } from '@/lib/client/api'
import { FOOD_CATEGORIES, type FoodItem } from '@/lib/nutrition/types'
import { computeLabelPer100, macroPercents, recipeSummary, scalePer100, type LabelBasis } from '@/lib/nutrition/calculator'

const fmt = (n: number, d = 1) => formatNum(n, d)
const fmtG = (n: number) => (Number.isInteger(Math.round(n * 100) / 100) ? fmt(n, 0) : fmt(n, 1))

const PREP_OPTIONS = [
  { value: 'processed', label: 'Industrializado / embalado' },
  { value: 'prepared', label: 'Preparado / pronto' },
  { value: 'cooked', label: 'Cozido' },
  { value: 'baked', label: 'Assado' },
  { value: 'fried', label: 'Frito' },
  { value: 'raw', label: 'Cru' },
  { value: 'dry', label: 'Seco / em pó' },
]

type RecipeIngredient = { food: FoodItem; grams: number; portions?: { label: string; weight_g: number }[] }

export default function CalculatorPage() {
  const { toast } = useToast()
  const [mode, setMode] = useState<'product' | 'recipe'>('product')

  // ===================== PRODUTO (RÓTULO) =====================
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [barcode, setBarcode] = useState('')
  const [category, setCategory] = useState('processed')
  const [prepState, setPrepState] = useState('processed')
  const [basis, setBasis] = useState<LabelBasis>('per100')
  const [basisGrams, setBasisGrams] = useState(100)
  const [kcal, setKcal] = useState<number | null>(null)
  const [protein, setProtein] = useState<number | null>(null)
  const [carbs, setCarbs] = useState<number | null>(null)
  const [fat, setFat] = useState<number | null>(null)
  const [satFat, setSatFat] = useState<number | null>(null)
  const [fiber, setFiber] = useState<number | null>(null)
  const [sugars, setSugars] = useState<number | null>(null)
  const [sodium, setSodium] = useState<number | null>(null)
  const [savingProduct, setSavingProduct] = useState(false)
  const [dupProduct, setDupProduct] = useState<any[]>([])
  const [createdProduct, setCreatedProduct] = useState<FoodItem | null>(null)

  const per100 = useMemo(
    () => computeLabelPer100({ basis, basisGrams, kcal, protein, carbs, fat, saturatedFat: satFat, fiber, sugars, sodiumMg: sodium }),
    [basis, basisGrams, kcal, protein, carbs, fat, satFat, fiber, sugars, sodium],
  )
  const pct = macroPercents(per100.protein, per100.carbs, per100.fat)
  const hasMacros = per100.protein + per100.carbs + per100.fat > 0
  const kcalInformed = kcal !== null && kcal > 0
  const basisLabel = basis === 'per100' ? 'por 100 g/ml' : basis === 'portion' ? `por porção de ${fmtG(basisGrams)} g/ml` : `pela embalagem de ${fmtG(basisGrams)} g/ml`
  const portionG = basis === 'portion' && basisGrams > 0 ? basisGrams : basis === 'package' && basisGrams > 0 ? basisGrams : 0

  function resetProduct() {
    setName(''); setBrand(''); setBarcode(''); setCategory('processed'); setPrepState('processed')
    setBasis('per100'); setBasisGrams(100)
    setKcal(null); setProtein(null); setCarbs(null); setFat(null); setSatFat(null); setFiber(null); setSugars(null); setSodium(null)
    setDupProduct([]); setCreatedProduct(null)
  }

  async function saveProduct(allowDup = false) {
    if (name.trim().length < 2) {
      toast('Informe o nome do produto.', 'error')
      return
    }
    if (!per100.kcal || per100.kcal <= 0) {
      toast('Informe o valor energético (kcal) ou os macronutrientes para calcular automaticamente.', 'error')
      return
    }
    setSavingProduct(true)
    if (!allowDup) setDupProduct([])
    try {
      const portionGrams = basis === 'portion' && basisGrams > 0 ? basisGrams : null
      const pkgGrams = basis === 'package' && basisGrams > 0 ? basisGrams : null
      const servingG = portionGrams || pkgGrams || 100
      const portions = portionGrams
        ? [{ label: `1 porção (${fmtG(portionGrams)} g)`, weight_g: portionGrams }, { label: '100 g', weight_g: 100 }]
        : [{ label: '100 g', weight_g: 100 }]
      const res = await apiFetch('/api/foods', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          brand: brand.trim() || undefined,
          barcode: barcode.replace(/\D/g, '') || undefined,
          category,
          prepState,
          calories: per100.kcal,
          protein: per100.protein,
          carbs: per100.carbs,
          fat: per100.fat,
          fiber: per100.fiber ?? undefined,
          saturatedFat: per100.saturatedFat ?? undefined,
          sugars: per100.sugars ?? undefined,
          sodiumMg: per100.sodiumMg ?? undefined,
          servingSizeG: servingG,
          servingLabel: portionGrams ? `1 porção (${fmtG(portionGrams)} g)` : pkgGrams ? `1 embalagem (${fmtG(pkgGrams)} g)` : '100 g',
          unitWeightG: portionGrams || pkgGrams || undefined,
          portions,
          allowDuplicate: allowDup,
        }),
      })
      setCreatedProduct(res.food)
      setDupProduct([])
      toast('Produto cadastrado com sucesso! Já pode ser buscado em Alimentos e no diário.', 'success')
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_CANDIDATES') {
        setDupProduct(err.data?.candidates || [])
        toast('Encontramos produtos parecidos. Confira abaixo antes de salvar mesmo assim.', 'info')
      } else {
        toast(err?.message || 'Não foi possível salvar o produto.', 'error')
      }
    } finally {
      setSavingProduct(false)
    }
  }

  // ===================== RECEITA =====================
  const [rName, setRName] = useState('')
  const [rServings, setRServings] = useState(4)
  const [rFinalWeight, setRFinalWeight] = useState<number | null>(null)
  const [rIngredients, setRIngredients] = useState<RecipeIngredient[]>([])
  const [rPickerOpen, setRPickerOpen] = useState(false)
  const [rAlsoRecipe, setRAlsoRecipe] = useState(true)
  const [savingRecipe, setSavingRecipe] = useState(false)
  const [dupRecipe, setDupRecipe] = useState<any[]>([])
  const [createdRecipe, setCreatedRecipe] = useState<FoodItem | null>(null)

  const rSummary = useMemo(() => recipeSummary(rIngredients, rFinalWeight, rServings), [rIngredients, rFinalWeight, rServings])

  function resetRecipe() {
    setRName(''); setRServings(4); setRFinalWeight(null); setRIngredients([])
    setDupRecipe([]); setCreatedRecipe(null); setRAlsoRecipe(true)
  }

  async function saveRecipe(allowDup = false) {
    if (rName.trim().length < 2) {
      toast('Informe o nome da receita ou preparação.', 'error')
      return
    }
    if (!rIngredients.length || rSummary.finalWeightG <= 0) {
      toast('Adicione pelo menos um ingrediente à receita.', 'error')
      return
    }
    if (!rSummary.per100.calories || rSummary.per100.calories <= 0) {
      toast('Os ingredientes não geraram calorias — verifique as quantidades.', 'error')
      return
    }
    setSavingRecipe(true)
    if (!allowDup) setDupRecipe([])
    try {
      const servingG = Math.max(1, Math.round(rSummary.servingG))
      const res = await apiFetch('/api/foods', {
        method: 'POST',
        body: JSON.stringify({
          name: rName.trim(),
          category: 'ready_meals',
          prepState: 'prepared',
          calories: rSummary.per100.calories,
          protein: rSummary.per100.protein,
          carbs: rSummary.per100.carbs,
          fat: rSummary.per100.fat,
          fiber: rSummary.per100.fiber || undefined,
          servingSizeG: servingG,
          servingLabel: `1 porção (${servingG} g)`,
          unitWeightG: servingG,
          portions: [
            { label: `1 porção (${servingG} g)`, weight_g: servingG },
            { label: '100 g', weight_g: 100 },
          ],
          allowDuplicate: allowDup,
        }),
      })
      let recipeSaved = false
      if (rAlsoRecipe && res.food?.id) {
        try {
          await apiFetch('/api/recipes', {
            method: 'POST',
            body: JSON.stringify({
              name: rName.trim(),
              servings: rSummary.servings,
              ingredients: rIngredients.map((i) => ({ foodId: i.food.id, quantityG: i.grams })),
            }),
          })
          recipeSaved = true
        } catch {
          // O alimento personalizado já foi salvo; a receita é um bônus
        }
      }
      setCreatedRecipe(res.food)
      setDupRecipe([])
      toast(
        recipeSaved
          ? 'Receita salva! Ela está disponível como alimento (por porção ou por 100 g) e também em Plano → Receitas.'
          : 'Receita salva como alimento personalizado! Já pode ser buscada em Alimentos e adicionada ao diário.',
        'success',
      )
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_CANDIDATES') {
        setDupRecipe(err.data?.candidates || [])
        toast('Encontramos alimentos parecidos. Confira abaixo antes de salvar mesmo assim.', 'info')
      } else {
        toast(err?.message || 'Não foi possível salvar a receita.', 'error')
      }
    } finally {
      setSavingRecipe(false)
    }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
          <Calculator className="w-7 h-7 text-[#d4ff3f]" /> Calculadora nutricional
        </h1>
        <p className="text-sm text-nx-muted mt-1">
          Cadastre um produto pelo rótulo ou monte uma receita com ingredientes reais — a tabela nutricional é calculada automaticamente, ao vivo.
        </p>
      </div>

      <TabBar
        ariaLabel="Tipo de cadastro"
        value={mode}
        onChange={(id) => setMode(id as 'product' | 'recipe')}
        tabs={[
          { id: 'product', label: 'Produto / rótulo', shortLabel: 'Produto', icon: Save },
          { id: 'recipe', label: 'Receita / ingredientes', shortLabel: 'Receita', icon: UtensilsCrossed },
        ]}
      />

      {/* ============================ PRODUTO ============================ */}
      {mode === 'product' && (
        <div className="space-y-5">
          {createdProduct && (
            <Card className="p-5 border-[#4ade80]/30 bg-[#4ade80]/[0.05]">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#4ade80] shrink-0" />
                <div className="flex-1 min-w-0">
                  <h3 className="font-display text-base font-semibold text-white">Produto cadastrado: {createdProduct.name}</h3>
                  <p className="text-xs text-nx-muted mt-1">
                    {fmt(createdProduct.calories_100g || 0, 0)} kcal · P {fmt(createdProduct.protein_100g || 0)} g · C {fmt(createdProduct.carbs_100g || 0)} g · G {fmt(createdProduct.fat_100g || 0)} g por 100 g.
                    Já aparece na busca de Alimentos, no diário, no plano e no scanner.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" variant="secondary" onClick={resetProduct}>Cadastrar outro produto</Button>
                    <Link href={`/alimentos?q=${encodeURIComponent(createdProduct.name)}`}><Button size="sm" variant="primary">Ver em Alimentos</Button></Link>
                  </div>
                </div>
              </div>
            </Card>
          )}

          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">1. Identificação</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="nx-label">Nome do produto *</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Barra de proteína sabor chocolate 40 g" />
              </div>
              <div>
                <label className="nx-label">Marca</label>
                <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Ex.: Growth Supplements" />
              </div>
              <div>
                <label className="nx-label">Código de barras (opcional)</label>
                <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} inputMode="numeric" placeholder="Ex.: 7891234567890" />
              </div>
              <div>
                <label className="nx-label">Categoria</label>
                <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {FOOD_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="nx-label">Tipo / preparo</label>
                <Select value={prepState} onChange={(e) => setPrepState(e.target.value)}>
                  {PREP_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </Select>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-white">2. Como os valores aparecem no rótulo?</h3>
              <p className="text-xs text-nx-muted mt-1">Escolha a base e digite os números exatamente como estão na embalagem — o app converte tudo para 100 g/ml automaticamente.</p>
            </div>
            <div role="radiogroup" aria-label="Base dos valores do rótulo" className="flex flex-wrap gap-2">
              {[
                { id: 'per100' as LabelBasis, label: 'Por 100 g/ml' },
                { id: 'portion' as LabelBasis, label: 'Por porção' },
                { id: 'package' as LabelBasis, label: 'Pela embalagem inteira' },
              ].map((b) => {
                const active = basis === b.id
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => { setBasis(b.id); if (b.id === 'per100') setBasisGrams(100) }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all active:scale-[0.98] ${active ? 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f] font-semibold' : 'border-nx-border text-nx-muted hover:text-white hover:border-white/20 bg-white/[0.02]'}`}
                  >
                    {active && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {b.label}
                  </button>
                )
              })}
            </div>
            {basis !== 'per100' && (
              <div className="max-w-xs">
                <label className="nx-label">{basis === 'portion' ? 'Tamanho de 1 porção (g/ml) *' : 'Conteúdo total da embalagem (g/ml) *'}</label>
                <NumberField min={1} max={10000} value={basisGrams} onValueChange={setBasisGrams} aria-label={basis === 'portion' ? 'Tamanho da porção em gramas' : 'Conteúdo da embalagem em gramas'} />
                <p className="text-[11px] text-nx-muted mt-1.5">Fator de conversão para 100 g/ml: × {fmt(per100.factor, 2)}</p>
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">3. Tabela nutricional ({basisLabel})</h3>
              <Badge tone="accent"><Sparkles className="w-3 h-3" /> cálculo automático</Badge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <label className="nx-label">Valor energético (kcal)</label>
                <NumberField min={0} max={900} value={kcal} onValueChange={setKcal} aria-label="Valor energético em kcal" />
              </div>
              <div>
                <label className="nx-label">Proteínas (g)</label>
                <NumberField min={0} max={100} value={protein} onValueChange={setProtein} aria-label="Proteínas em gramas" />
              </div>
              <div>
                <label className="nx-label">Carboidratos (g)</label>
                <NumberField min={0} max={100} value={carbs} onValueChange={setCarbs} aria-label="Carboidratos em gramas" />
              </div>
              <div>
                <label className="nx-label">Gorduras totais (g)</label>
                <NumberField min={0} max={100} value={fat} onValueChange={setFat} aria-label="Gorduras totais em gramas" />
              </div>
              <div>
                <label className="nx-label">Gorduras saturadas (g)</label>
                <NumberField min={0} max={100} value={satFat} onValueChange={setSatFat} aria-label="Gorduras saturadas em gramas" />
              </div>
              <div>
                <label className="nx-label">Fibras (g)</label>
                <NumberField min={0} max={100} value={fiber} onValueChange={setFiber} aria-label="Fibras em gramas" />
              </div>
              <div>
                <label className="nx-label">Açúcares (g)</label>
                <NumberField min={0} max={100} value={sugars} onValueChange={setSugars} aria-label="Açúcares em gramas" />
              </div>
              <div>
                <label className="nx-label">Sódio (mg)</label>
                <NumberField min={0} max={40000} value={sodium} onValueChange={setSodium} aria-label="Sódio em miligramas" />
              </div>
            </div>

            {hasMacros && (
              <div className={`p-3.5 rounded-xl border text-xs leading-relaxed ${!kcalInformed || (per100.kcalDiffPct !== null && Math.abs(per100.kcalDiffPct) <= 20) ? 'bg-[#4ade80]/[0.06] border-[#4ade80]/25 text-[#9cf0bd]' : 'bg-[#f5b942]/[0.07] border-[#f5b942]/25 text-[#f7c76a]'}`}>
                {!kcalInformed ? (
                  <>Sem kcal informada: calculamos pelos macronutrientes (4×P + 4×C + 9×G) = <strong className="text-white">{per100.kcalFromMacros} kcal</strong> por 100 g.</>
                ) : per100.kcalDiffPct !== null && Math.abs(per100.kcalDiffPct) <= 20 ? (
                  <>Confere: 4×{fmt(per100.protein)} + 4×{fmt(per100.carbs)} + 9×{fmt(per100.fat)} = {per100.kcalFromMacros} kcal/100 g (diferença de {fmt(per100.kcalDiffPct)}% em relação ao rótulo).</>
                ) : (
                  <>Atenção: o rótulo informa {fmt(per100.kcal, 0)} kcal/100 g, mas os macros somam {per100.kcalFromMacros} kcal (diferença de {fmt(per100.kcalDiffPct ?? 0)}%). Confira os valores — fibras/álcoois e arredondamentos do rótulo podem explicar parte da diferença.</>
                )}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Tabela calculadora (ao vivo)</h3>
              <span className="text-[11px] text-nx-dim">atualiza a cada número digitado</span>
            </div>
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-xs min-w-[420px]">
                <thead>
                  <tr className="text-nx-dim border-b border-nx-border">
                    <th className="text-left font-medium py-2 pr-2">Nutriente</th>
                    <th className="text-right font-medium py-2 px-2">Por 100 g/ml</th>
                    {portionG > 0 && (
                      <th className="text-right font-medium py-2 px-2">{basis === 'package' ? `Na embalagem (${fmtG(portionG)} g)` : `Por porção (${fmtG(portionG)} g)`}</th>
                    )}
                    <th className="text-right font-medium py-2 pl-2">% das kcal</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {[
                    { label: 'Valor energético', v100: per100.kcal, unit: 'kcal', d: 0, p: null as number | null },
                    { label: 'Proteínas', v100: per100.protein, unit: 'g', d: 1, p: pct.protein },
                    { label: 'Carboidratos', v100: per100.carbs, unit: 'g', d: 1, p: pct.carbs },
                    { label: 'Gorduras totais', v100: per100.fat, unit: 'g', d: 1, p: pct.fat },
                    { label: 'Gorduras saturadas', v100: per100.saturatedFat, unit: 'g', d: 1, p: null },
                    { label: 'Fibras', v100: per100.fiber, unit: 'g', d: 1, p: null },
                    { label: 'Açúcares', v100: per100.sugars, unit: 'g', d: 1, p: null },
                    { label: 'Sódio', v100: per100.sodiumMg, unit: 'mg', d: 0, p: null },
                  ].map((row) => {
                    const scaled = portionG > 0 && row.v100 !== null ? (row.v100 * portionG) / 100 : null
                    return (
                      <tr key={row.label} className="border-b border-white/[0.04]">
                        <td className="py-2 pr-2 font-sans text-nx-muted">{row.label}</td>
                        <td className="text-right py-2 px-2 text-white">{row.v100 === null ? '—' : `${fmt(row.v100, row.d)} ${row.unit}`}</td>
                        {portionG > 0 && <td className="text-right py-2 px-2 text-white">{scaled === null ? '—' : `${fmt(scaled, row.d)} ${row.unit}`}</td>}
                        <td className="text-right py-2 pl-2 text-nx-muted">{row.p === null || !hasMacros ? '—' : `${fmt(row.p)}%`}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {dupProduct.length > 0 && (
            <Card className="p-4 border-[#f5b942]/30 bg-[#f5b942]/[0.05] space-y-3">
              <p className="text-xs text-[#f7c76a] font-semibold">Já existem itens parecidos no catálogo:</p>
              <ul className="text-xs text-nx-muted space-y-1.5">
                {dupProduct.map((c: any) => (
                  <li key={c.id} className="flex justify-between gap-2"><span className="text-white">{c.name}</span><span className="font-mono-num shrink-0">{fmt(c.calories_100g || 0, 0)} kcal/100g</span></li>
                ))}
              </ul>
              <Button size="sm" variant="secondary" loading={savingProduct} onClick={() => saveProduct(true)}>Salvar mesmo assim</Button>
            </Card>
          )}

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button variant="ghost" onClick={resetProduct}>Limpar</Button>
            <Button variant="primary" size="lg" loading={savingProduct} onClick={() => saveProduct(false)}>
              <Save className="w-4 h-4" /> Salvar produto
            </Button>
          </div>
        </div>
      )}

      {/* ============================ RECEITA ============================ */}
      {mode === 'recipe' && (
        <div className="space-y-5">
          {createdRecipe && (
            <Card className="p-5 border-[#4ade80]/30 bg-[#4ade80]/[0.05]">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#4ade80] shrink-0" />
                <div className="flex-1 min-w-0">
                  <h3 className="font-display text-base font-semibold text-white">Receita cadastrada: {createdRecipe.name}</h3>
                  <p className="text-xs text-nx-muted mt-1">
                    {fmt(createdRecipe.calories_100g || 0, 0)} kcal · P {fmt(createdRecipe.protein_100g || 0)} g · C {fmt(createdRecipe.carbs_100g || 0)} g · G {fmt(createdRecipe.fat_100g || 0)} g por 100 g.
                    Ao adicionar no diário, dá para escolher por gramas ou por porção.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" variant="secondary" onClick={resetRecipe}>Cadastrar outra receita</Button>
                    <Link href={`/alimentos?q=${encodeURIComponent(createdRecipe.name)}`}><Button size="sm" variant="primary">Ver em Alimentos</Button></Link>
                    <Link href="/plano"><Button size="sm" variant="outline">Abrir Plano</Button></Link>
                  </div>
                </div>
              </div>
            </Card>
          )}

          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">1. Sobre a receita</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-3">
                <label className="nx-label">Nome da receita / preparação *</label>
                <Input value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Ex.: Bolo de aveia proteico, Panqueca de banana, Marmita de frango com batata-doce" />
              </div>
              <div>
                <label className="nx-label">Rende quantas porções? *</label>
                <NumberField min={1} max={100} allowDecimal={false} value={rServings} onValueChange={setRServings} aria-label="Número de porções" />
              </div>
              <div className="sm:col-span-2">
                <label className="nx-label">Peso final depois de pronto (g) — opcional</label>
                <NumberField min={1} max={20000} value={rFinalWeight ?? 0} onValueChange={(v) => setRFinalWeight(v > 0 ? v : null)} aria-label="Peso final da receita em gramas" />
                <p className="text-[11px] text-nx-muted mt-1.5">
                  Em branco usamos a soma dos ingredientes ({fmt(rSummary.rawWeightG, 0)} g). Se a receita perde água ao assar/cozinhar, informe o peso final para a tabela ficar exata.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">2. Ingredientes ({rIngredients.length})</h3>
              <Button size="sm" variant="primary" onClick={() => setRPickerOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Adicionar ingrediente
              </Button>
            </div>
            {rIngredients.length === 0 ? (
              <p className="text-xs text-nx-muted py-4 text-center">Nenhum ingrediente ainda. Toque em <strong className="text-white">Adicionar ingrediente</strong> e escolha da base (TACO, USDA, rótulos ou seus cadastros) — dá para informar por gramas ou por colher/fatia/unidade.</p>
            ) : (
              <div className="space-y-2">
                {rIngredients.map((ing, idx) => (
                  <div key={`${ing.food.id}-${idx}`} className="p-2.5 rounded-xl bg-white/[0.03] border border-nx-border text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white flex-1 truncate font-medium">{ing.food.name}</span>
                      <span className="text-nx-muted font-mono-num shrink-0">{fmt(scalePer100({ calories: ing.food.calories_100g || 0, protein: ing.food.protein_100g || 0, carbs: ing.food.carbs_100g || 0, fat: ing.food.fat_100g || 0, fiber: ing.food.fiber_100g || 0 }, ing.grams).calories, 0)} kcal</span>
                      <button onClick={() => setRIngredients((prev) => prev.filter((_, i) => i !== idx))} className="text-nx-dim hover:text-[#f25555] p-1" aria-label={`Remover ${ing.food.name}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <PortionQuantity
                      compact
                      food={ing.food}
                      portions={ing.portions || []}
                      grams={ing.grams}
                      onGramsChange={(v) => setRIngredients((prev) => prev.map((x, i) => (i === idx ? { ...x, grams: v } : x)))}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Tabela calculadora da receita (ao vivo)</h3>
              <Badge tone="accent"><Sparkles className="w-3 h-3" /> automática</Badge>
            </div>
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-xs min-w-[420px]">
                <thead>
                  <tr className="text-nx-dim border-b border-nx-border">
                    <th className="text-left font-medium py-2 pr-2">Nutriente</th>
                    <th className="text-right font-medium py-2 px-2">Total da receita</th>
                    <th className="text-right font-medium py-2 px-2">Por 100 g</th>
                    <th className="text-right font-medium py-2 pl-2">Por porção ({fmtG(rSummary.servingG)} g)</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {[
                    { label: 'Valor energético', t: rSummary.total.calories, p100: rSummary.per100.calories, ps: rSummary.perServing.calories, unit: 'kcal', d: 0 },
                    { label: 'Proteínas', t: rSummary.total.protein, p100: rSummary.per100.protein, ps: rSummary.perServing.protein, unit: 'g', d: 1 },
                    { label: 'Carboidratos', t: rSummary.total.carbs, p100: rSummary.per100.carbs, ps: rSummary.perServing.carbs, unit: 'g', d: 1 },
                    { label: 'Gorduras totais', t: rSummary.total.fat, p100: rSummary.per100.fat, ps: rSummary.perServing.fat, unit: 'g', d: 1 },
                    { label: 'Fibras', t: rSummary.total.fiber, p100: rSummary.per100.fiber, ps: rSummary.perServing.fiber, unit: 'g', d: 1 },
                  ].map((row) => (
                    <tr key={row.label} className="border-b border-white/[0.04]">
                      <td className="py-2 pr-2 font-sans text-nx-muted">{row.label}</td>
                      <td className="text-right py-2 px-2 text-white">{fmt(row.t, row.d)} {row.unit}</td>
                      <td className="text-right py-2 px-2 text-white">{fmt(row.p100, row.d)} {row.unit}</td>
                      <td className="text-right py-2 pl-2 text-[#d4ff3f] font-semibold">{fmt(row.ps, row.d)} {row.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-nx-dim">
              Peso dos ingredientes: {fmt(rSummary.rawWeightG, 0)} g · Peso final considerado: {fmt(rSummary.finalWeightG, 0)} g · Rendimento: {rSummary.servings} porção(ões) de {fmtG(rSummary.servingG)} g ·
              Distribuição calórica: P {fmt(rSummary.percents.protein)}% · C {fmt(rSummary.percents.carbs)}% · G {fmt(rSummary.percents.fat)}%
            </p>
          </Card>

          <Card className="p-4 space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-nx-muted cursor-pointer">
              <input type="checkbox" checked={rAlsoRecipe} onChange={(e) => setRAlsoRecipe(e.target.checked)} className="mt-0.5 accent-[#d4ff3f]" />
              <span>Salvar também em <strong className="text-white">Plano → Receitas</strong> (mantém a lista de ingredientes para editar depois). O alimento personalizado com a tabela por porção é criado de qualquer forma.</span>
            </label>
            {dupRecipe.length > 0 && (
              <div className="p-3 rounded-xl bg-[#f5b942]/[0.07] border border-[#f5b942]/25 space-y-2">
                <p className="text-xs text-[#f7c76a] font-semibold">Já existem itens parecidos no catálogo:</p>
                <ul className="text-xs text-nx-muted space-y-1">
                  {dupRecipe.map((c: any) => (
                    <li key={c.id} className="flex justify-between gap-2"><span className="text-white">{c.name}</span><span className="font-mono-num shrink-0">{fmt(c.calories_100g || 0, 0)} kcal/100g</span></li>
                  ))}
                </ul>
                <Button size="sm" variant="secondary" loading={savingRecipe} onClick={() => saveRecipe(true)}>Salvar mesmo assim</Button>
              </div>
            )}
          </Card>

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button variant="ghost" onClick={resetRecipe}>Limpar</Button>
            <Button variant="primary" size="lg" loading={savingRecipe} onClick={() => saveRecipe(false)} disabled={!rIngredients.length}>
              <Save className="w-4 h-4" /> Salvar receita
            </Button>
          </div>
        </div>
      )}

      <Card className="p-4">
        <div className="flex items-start gap-2.5 text-xs text-nx-muted leading-relaxed">
          <Info className="w-4 h-4 text-[#60a5fa] shrink-0 mt-0.5" />
          <p>
            <strong className="text-white">Dica:</strong> os valores de rótulos podem variar por sabor, versão (zero, light, sem lactose) e tamanho da embalagem — cadastre cada um separadamente.
            Seus produtos e receitas ficam salvos na sua conta e aparecem na busca de Alimentos, no diário, no plano alimentar e no scanner.
          </p>
        </div>
      </Card>

      <FoodPickerModal
        open={rPickerOpen}
        onClose={() => setRPickerOpen(false)}
        onSelect={(sel: SelectedFoodPortion) => setRIngredients((prev) => [...prev, { food: sel.food, grams: sel.grams, portions: sel.portions || [] }])}
        title="Escolher ingrediente da receita"
        actionLabel="Adicionar ingrediente"
      />
    </div>
  )
}
