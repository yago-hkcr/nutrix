import { guardApi } from '@/lib/server/guard'
import { jsonOk, toNumberOrNull } from '@/lib/server/http'
import { getAllVisibleFoods } from '@/lib/db/food-repo'
import { scoreFoodMatch, detectPrepQuery, normalizeText } from '@/lib/nutrition/food-search'
import { searchUsdaFoods } from '@/lib/integrations/usda'
import { searchOffFoods } from '@/lib/integrations/openfoodfacts'
import { findSubstitutions } from '@/lib/nutrition/substitutions'
import type { FoodItem } from '@/lib/nutrition/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response

  const url = new URL(req.url)
  const q = (url.searchParams.get('q') || '').trim().slice(0, 120)
  const category = url.searchParams.get('category') || ''
  const prepState = url.searchParams.get('prepState') || ''
  const brand = normalizeText(url.searchParams.get('brand') || '')
  const source = url.searchParams.get('source') || ''
  const country = normalizeText(url.searchParams.get('country') || '')
  const minProtein = toNumberOrNull(url.searchParams.get('minProtein'), 0, 100)
  const maxCalories = toNumberOrNull(url.searchParams.get('maxCalories'), 0, 1000)
  const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1)
  const pageSize = Math.min(60, Math.max(5, Number(url.searchParams.get('pageSize') || '24') || 24))
  const live = url.searchParams.get('live') || 'none' // none | off | usda | all
  const similarToId = Number(url.searchParams.get('similarTo') || '0')

  const allVisible = await getAllVisibleFoods(auth.user.id)
  let filtered: { food: FoodItem; score: number }[] = []
  const targetPrep = prepState || detectPrepQuery(q) || null

  for (const food of allVisible) {
    if (category && String(food.category) !== category) continue
    if (prepState && String(food.prep_state) !== prepState) continue
    if (source && food.source_code !== source) continue
    if (brand && !normalizeText(food.brand || '').includes(brand) && !normalizeText(food.name).includes(brand)) continue
    if (country && !normalizeText(food.country || '').includes(country)) continue
    if (minProtein !== null && (food.protein_100g ?? -1) < minProtein) continue
    if (maxCalories !== null && (food.calories_100g ?? 99999) > maxCalories) continue

    let score = 1
    if (q) {
      score = scoreFoodMatch(q, food, { targetPrep })
      // Filtros estritos por nutrientes não exigem match textual se q for filtro numérico puro
      if (score < 42) continue
      // Desempate: catálogo curado/verificado tem prioridade sobre itens em cache de fontes externas
      const bonus = food.source_code === 'LABEL' ? 24 : food.source_code === 'TACO' ? 10 : food.source_code === 'TBCA' ? 8 : food.source_code === 'USDA' ? 6 : 0
      score += bonus
    } else {
      score = String(food.source_code) === 'TACO' ? 10 : 5
    }
    filtered.push({ food, score })
  }

  filtered.sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name))
  const totalLocal = filtered.length
  const start = (page - 1) * pageSize
  const localItems = filtered.slice(start, start + pageSize).map((x) => x.food)

  const externalItems: FoodItem[] = []
  const liveErrors: { provider: string; code: string; message: string }[] = []
  let translatedQuery: string | null = null

  if (q.length >= 2 && (live === 'off' || live === 'usda' || live === 'all')) {
    if (live === 'off' || live === 'all') {
      try {
        const off = await searchOffFoods(q, { pageSize: 20 })
        for (const it of off.items) externalItems.push(it)
      } catch (err: any) {
        liveErrors.push({ provider: 'Open Food Facts', code: err?.code || 'OFF_ERROR', message: err?.message || 'Falha ao consultar Open Food Facts' })
      }
    }
    if (live === 'usda' || live === 'all') {
      try {
        const usda = await searchUsdaFoods(q, { pageSize: 15 })
        translatedQuery = usda.translatedQuery
        for (const it of usda.items) externalItems.push(it)
      } catch (err: any) {
        liveErrors.push({ provider: 'USDA', code: err?.code || 'USDA_ERROR', message: err?.message || 'Falha ao consultar USDA' })
      }
    }
  }

  // Alimentos semelhantes (por equivalência nutricional) quando similarTo informado
  let similarFoods: { food: FoodItem; grams: number; similarityPct: number }[] = []
  if (Number.isInteger(similarToId) && similarToId > 0) {
    const target = allVisible.find((f) => f.id === similarToId)
    if (target) {
      similarFoods = findSubstitutions(target, 100, allVisible, {}, 6).map((s) => ({ food: s.food, grams: s.grams, similarityPct: s.similarityPct }))
    }
  }

  return jsonOk({
    local: localItems,
    totalLocal,
    page,
    pageSize,
    hasMoreLocal: start + pageSize < totalLocal,
    external: externalItems.filter((f, idx, arr) => arr.findIndex((x) => x.id === f.id) === idx),
    liveErrors,
    translatedQuery,
    similarFoods,
    catalogCount: allVisible.length,
  })
}
