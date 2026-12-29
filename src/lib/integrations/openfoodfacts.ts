/**
 * Integração oficial Open Food Facts (gratuita, sem chave de API).
 * - Busca textual (produtos industrializados mundo afora, inclui Brasil) e por código de barras.
 * - Usa User-Agent identificado conforme diretrizes da OFF.
 * - Nunca usa nutriments_estimated (estimativas automáticas) como se fossem rótulo declarado.
 * - Converte sódio de g/100g para mg/100g (regra da OFF).
 */

import { fetchWithRetry, IntegrationError } from './http-retry'
import { findFoodById, logSync, setCache, getCached, upsertFoodRecord, type ExternalFoodPayload } from '../db/food-repo'
import { kJToKcal } from '../nutrition/units'
import type { FoodItem } from '../nutrition/types'
import { normalizeText } from '../nutrition/food-search'

const USER_AGENT = 'NutrixSportsNutrition/1.0 (https://nutrix.app; Brazilian Sports Nutrition SaaS; contact: admin@nutrix.local)'

const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_pt',
  'product_name_en',
  'generic_name',
  'brands',
  'categories',
  'nutriments',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'quantity',
  'product_quantity',
  'countries_tags',
  'allergens_tags',
  'traces_tags',
  'labels',
  'image_front_url',
  'image_front_small_url',
  'nova_group',
].join(',')

const ALLERGEN_OFF_MAP: Record<string, string> = {
  'en:milk': 'leite',
  'en:lactose': 'lactose',
  'en:gluten': 'gluten',
  'en:eggs': 'ovo',
  'en:peanuts': 'amendoim',
  'en:soybeans': 'soja',
  'en:crustaceans': 'crustaceos',
  'en:fish': 'peixe',
  'en:tree-nuts': 'castanhas',
  'en:nuts': 'castanhas',
  'en:celery': 'aipo',
  'en:mustard': 'mostarda',
  'en:sesame-seeds': 'gergelim',
  'en:sulphur-dioxide-and-sulphites': 'sulfitos',
}

function mapAllergens(tags: unknown): string[] {
  if (!Array.isArray(tags)) return []
  const set = new Set<string>()
  for (const t of tags) {
    const s = String(t).toLowerCase()
    if (ALLERGEN_OFF_MAP[s]) set.add(ALLERGEN_OFF_MAP[s])
  }
  return Array.from(set)
}

function inferOffCategory(product: any): string {
  const cats = normalizeText(`${product.categories || ''} ${product.generic_name || ''} ${product.product_name || ''}`)
  if (cats.includes('supplement') || cats.includes('protein powder') || cats.includes('whey') || cats.includes('suplemento') || cats.includes('creatine')) return 'supplements'
  if (cats.includes('drink') || cats.includes('beverage') || cats.includes('soda') || cats.includes('juice') || cats.includes('refrigerante') || cats.includes('bebida') || cats.includes('cerveja') || cats.includes('water')) return 'beverages'
  if (cats.includes('dairy') || cats.includes('milk') || cats.includes('cheese') || cats.includes('yogurt') || cats.includes('iogurte') || cats.includes('queijo') || cats.includes('leite')) return 'dairy'
  if (cats.includes('snack') || cats.includes('biscuit') || cats.includes('cookie') || cats.includes('chocolate') || cats.includes('candy') || cats.includes('chips') || cats.includes('bolacha') || cats.includes('biscoito') || cats.includes('salgadinho')) return 'processed'
  if (cats.includes('cereal') || cats.includes('bread') || cats.includes('pasta') || cats.includes('rice') || cats.includes('flour') || cats.includes('pao')) return 'grains'
  if (cats.includes('meat') || cats.includes('chicken') || cats.includes('beef') || cats.includes('pork')) return 'meats'
  if (cats.includes('ready') || cats.includes('meal') || cats.includes('prato pronto') || cats.includes('congelado')) return 'ready_meals'
  return 'processed'
}

export function mapOffProductToPayload(product: any): ExternalFoodPayload | null {
  const name = product.product_name_pt || product.product_name || product.generic_name || ''
  if (!name || typeof name !== 'string' || name.trim().length < 2) return null
  const nut = product.nutriments || {}

  // Apenas valores declarados (não nutriments_estimated)
  const num = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v.replace(',', '.')) : NaN
    return Number.isFinite(n) && n >= 0 ? n : null
  }

  const protein = num(nut['proteins_100g'])
  const carbs = num(nut['carbohydrates_100g'])
  const fat = num(nut['fat_100g'])
  const fiber = num(nut['fiber_100g'])
  const sugars = num(nut['sugars_100g'])
  const satFat = num(nut['saturated-fat_100g'])
  const sodiumG = num(nut['sodium_100g'])
  let sodiumMg: number | null = sodiumG !== null ? Math.round(sodiumG * 1000 * 10) / 10 : null
  if (sodiumMg === null) {
    const saltG = num(nut['salt_100g'])
    if (saltG !== null) sodiumMg = Math.round(saltG * 400 * 10) / 10 // 1g sal ≈ 400mg sódio (fórmula oficial)
  }

  let calories = num(nut['energy-kcal_100g'])
  if (calories === null) {
    const kj = num(nut['energy-kj_100g']) ?? num(nut['energy_100g'])
    if (kj !== null && nut['energy-kcal_100g'] === undefined) calories = Math.round(kJToKcal(kj) * 10) / 10
  }
  if (calories === null && (protein !== null || carbs !== null || fat !== null)) {
    calories = Math.round(((protein ?? 0) * 4 + (carbs ?? 0) * 4 + (fat ?? 0) * 9) * 10) / 10
  }

  const code = product.code ? String(product.code) : null
  const servingQ = num(product.serving_quantity)
  const productQ = num(String(product.product_quantity || '').replace(',', '.'))

  return {
    sourceCode: 'OFF',
    externalId: code ? `off-${code}` : null,
    name: name.trim(),
    internationalName: product.product_name_en || product.generic_name || name.trim(),
    category: inferOffCategory(product),
    brand: product.brands ? String(product.brands).split(',')[0].trim() : null,
    barcode: code,
    calories_100g: calories,
    protein_100g: protein !== null ? Math.round(protein * 10) / 10 : null,
    carbs_100g: carbs !== null ? Math.round(carbs * 10) / 10 : null,
    fat_100g: fat !== null ? Math.round(fat * 10) / 10 : null,
    saturated_fat_100g: satFat !== null ? Math.round(satFat * 10) / 10 : null,
    fiber_100g: fiber !== null ? Math.round(fiber * 10) / 10 : null,
    sugars_100g: sugars !== null ? Math.round(sugars * 10) / 10 : null,
    sodium_mg_100g: sodiumMg,
    serving_size_g: servingQ && servingQ > 0 ? servingQ : 100,
    serving_label: product.serving_size || (servingQ ? `${servingQ} g` : '100 g'),
    unit_weight_g: productQ && productQ > 0 && productQ < 2000 ? productQ : servingQ,
    prep_state: 'processed',
    country: Array.isArray(product.countries_tags) && product.countries_tags.includes('en:brazil') ? 'BR' : 'GLOBAL',
    budget_tier: 'medium',
    image_url: product.image_front_small_url || product.image_front_url || null,
    allergens: mapAllergens([...(product.allergens_tags || []), ...(product.traces_tags || [])]),
    tags: ['off_product'],
    reference_label: `Open Food Facts (código ${code || 's/ código'})${calories === null || protein === null ? ' — dados nutricionais parciais' : ''}`,
  }
}

export async function getOffProductByBarcode(barcode: string): Promise<{ food: FoodItem | null; found: boolean }> {
  const clean = String(barcode || '').replace(/\D/g, '')
  if (clean.length < 6 || clean.length > 18) {
    throw new IntegrationError('Código de barras inválido (informe de 6 a 18 dígitos numéricos).', 400, 'INVALID_BARCODE')
  }
  const started = Date.now()
  const cacheKey = `off:barcode:${clean}`
  const cachedIds = await getCached<{ id: number }>(cacheKey)
  if (cachedIds) {
    const f = await findFoodById(cachedIds.id, 0)
    if (f) return { food: f, found: true }
  }

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json?fields=${OFF_FIELDS}`
  try {
    const res = await fetchWithRetry(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      // 20s: a Open Food Facts pode ficar lenta a partir de datacenters (ex.: Render/Oregon)
      timeoutMs: 20000,
    }, 2)

    if (!res.ok) {
      await logSync({ source: 'OFF', operation: 'barcode', query: clean, status: 'error', errorMessage: `HTTP ${res.status}`, durationMs: Date.now() - started })
      throw new IntegrationError(`Open Food Facts indisponível no momento (HTTP ${res.status}).`, 502, 'OFF_UPSTREAM_ERROR')
    }
    const json = await res.json()
    if (json.status !== 1 || !json.product) {
      await logSync({ source: 'OFF', operation: 'barcode', query: clean, status: 'not_found', itemsSynced: 0, durationMs: Date.now() - started })
      return { food: null, found: false }
    }
    const payload = mapOffProductToPayload(json.product)
    if (!payload) {
      return { food: null, found: false }
    }
    const { id } = await upsertFoodRecord(payload)
    await setCache(cacheKey, { id }, 7 * 24 * 3600)
    await logSync({ source: 'OFF', operation: 'barcode', query: clean, status: 'ok', itemsSynced: 1, durationMs: Date.now() - started })
    return { food: await findFoodById(id, 0), found: true }
  } catch (err) {
    if (err instanceof IntegrationError) throw err
    await logSync({ source: 'OFF', operation: 'barcode', query: clean, status: 'error', errorMessage: String(err).slice(0, 200), durationMs: Date.now() - started })
    throw new IntegrationError('Não foi possível consultar a Open Food Facts. Verifique a conexão.', 502, 'OFF_NETWORK_ERROR')
  }
}

export async function searchOffFoods(query: string, options?: { pageSize?: number; page?: number }): Promise<{ items: FoodItem[]; count: number; fromCache: boolean }> {
  const q = query.trim().slice(0, 120)
  if (q.length < 2) return { items: [], count: 0, fromCache: false }
  const pageSize = Math.min(Math.max(options?.pageSize ?? 20, 1), 40)
  const page = Math.min(Math.max(options?.page ?? 1, 1), 20)
  const cacheKey = `off:search:v3:${normalizeText(q)}:${page}:${pageSize}`
  const cached = await getCached<{ ids: number[]; count: number }>(cacheKey)
  if (cached) {
    const items = (await Promise.all(cached.ids.map((id) => findFoodById(id, 0)))).filter(Boolean) as FoodItem[]
    if (items.length) return { items, count: cached.count, fromCache: true }
  }

  const started = Date.now()
  // Busca textual oficial da OFF filtrada para o mercado brasileiro (countries=Brazil&lc=pt):
  // prioriza produtos vendidos no Brasil, com nomes e rótulos em português.
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${pageSize}&page=${page}&countries=Brazil&lc=pt&fields=${OFF_FIELDS}`
  try {
    const res = await fetchWithRetry(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      timeoutMs: 20000,
    }, 2)

    if (!res.ok) {
      await logSync({ source: 'OFF', operation: 'search', query: q, status: 'error', errorMessage: `HTTP ${res.status}`, durationMs: Date.now() - started })
      throw new IntegrationError(`Open Food Facts retornou HTTP ${res.status}.`, 502, 'OFF_UPSTREAM_ERROR')
    }
    const json = await res.json()
    const products = Array.isArray(json.products) ? json.products : []
    const ids: number[] = []
    for (const p of products) {
      const payload = mapOffProductToPayload(p)
      if (!payload) continue
      if (payload.calories_100g === null) continue // evita poluir busca com produtos sem calorias declaradas
      const { id } = await upsertFoodRecord(payload)
      if (!ids.includes(id)) ids.push(id)
    }
    await logSync({ source: 'OFF', operation: 'search', query: q, status: 'ok', itemsSynced: ids.length, durationMs: Date.now() - started })
    await setCache(cacheKey, { ids, count: json.count || ids.length }, 12 * 3600)
    const items = (await Promise.all(ids.map((id) => findFoodById(id, 0)))).filter(Boolean) as FoodItem[]
    return { items, count: json.count || items.length, fromCache: false }
  } catch (err) {
    if (err instanceof IntegrationError) throw err
    await logSync({ source: 'OFF', operation: 'search', query: q, status: 'error', errorMessage: String(err).slice(0, 200), durationMs: Date.now() - started })
    throw new IntegrationError('Falha de conexão ao consultar Open Food Facts.', 502, 'OFF_NETWORK_ERROR')
  }
}
