/**
 * Integração oficial USDA FoodData Central (servidor apenas).
 * - Chave mantida em process.env (padrão gratuito DEMO_KEY embutido, sem cadastro).
 * - Cache em banco (api_cache), retry com backoff, tratamento de 429, log de sync.
 * - Distingue estado de preparo pela descrição e dataType oficiais.
 */

import { fetchWithRetry, IntegrationError } from './http-retry'
import { findFoodById, logSync, setCache, getCached, upsertFoodRecord, type ExternalFoodPayload } from '../db/food-repo'
import { kJToKcal } from '../nutrition/units'
import type { FoodItem, PrepState } from '../nutrition/types'
import { normalizeText } from '../nutrition/food-search'

const PT_EN_TERMS: [string, string][] = [
  ['peito de frango', 'chicken breast'],
  ['frango', 'chicken'],
  ['arroz integral', 'brown rice'],
  ['arroz', 'rice'],
  ['feijao preto', 'black beans'],
  ['feijao carioca', 'pinto beans'],
  ['feijao', 'beans'],
  ['carne moida', 'ground beef'],
  ['carne bovina', 'beef'],
  ['carne de boi', 'beef'],
  ['patinho', 'beef round'],
  ['alcatra', 'beef top sirloin'],
  ['coxao', 'beef round'],
  ['patinho moido', 'ground beef'],
  ['lombo suino', 'pork loin'],
  ['pescoco', 'pork'],
  ['porco', 'pork'],
  ['batata doce', 'sweet potato'],
  ['batata inglesa', 'potato'],
  ['batata frita', 'french fries'],
  ['batata', 'potato'],
  ['mandioca', 'cassava'],
  ['aipim', 'cassava'],
  ['ovo de galinha', 'egg'],
  ['ovos', 'eggs'],
  ['ovo', 'egg'],
  ['leite integral', 'whole milk'],
  ['leite desnatado', 'skim milk'],
  ['leite', 'milk'],
  ['iogurte natural', 'plain yogurt'],
  ['iogurte grego', 'greek yogurt'],
  ['iogurte', 'yogurt'],
  ['queijo mussarela', 'mozzarella cheese'],
  ['queijo muçarela', 'mozzarella cheese'],
  ['queijo cottage', 'cottage cheese'],
  ['queijo parmesao', 'parmesan cheese'],
  ['queijo', 'cheese'],
  ['pao frances', 'french bread roll'],
  ['pao integral', 'whole wheat bread'],
  ['pao de forma', 'bread'],
  ['pao', 'bread'],
  ['macarrao integral', 'whole wheat pasta'],
  ['macarrao', 'spaghetti pasta'],
  ['massa', 'pasta'],
  ['aveia', 'oats'],
  ['tapioca', 'tapioca'],
  ['whey protein', 'whey protein powder'],
  ['whey', 'whey protein'],
  ['creatina', 'creatine'],
  ['peixe', 'fish'],
  ['salmão', 'salmon'],
  ['salmao', 'salmon'],
  ['tilapia', 'tilapia'],
  ['atum', 'tuna'],
  ['sardinha', 'sardines'],
  ['bacalhau', 'cod fish'],
  ['camarao', 'shrimp'],
  ['lentilha', 'lentils'],
  ['graodebico', 'chickpeas'],
  ['grao de bico', 'chickpeas'],
  ['soja', 'soy'],
  ['brocolis', 'broccoli'],
  ['brócolis', 'broccoli'],
  ['cenoura', 'carrots'],
  ['couve', 'kale'],
  ['espinafre', 'spinach'],
  ['alface', 'lettuce'],
  ['tomate', 'tomato'],
  ['cebola', 'onion'],
  ['abobrinha', 'zucchini'],
  ['abobora', 'pumpkin'],
  ['abóbora', 'pumpkin'],
  ['vagem', 'green beans'],
  ['milho', 'sweet corn'],
  ['maçã', 'apple'],
  ['maca', 'apple'],
  ['banana', 'banana'],
  ['mamao', 'papaya'],
  ['mamão', 'papaya'],
  ['manga', 'mango'],
  ['morango', 'strawberry'],
  ['uva', 'grapes'],
  ['melancia', 'watermelon'],
  ['abacaxi', 'pineapple'],
  ['laranja', 'orange'],
  ['limao', 'lemon'],
  ['limão', 'lemon'],
  ['goiaba', 'guava'],
  ['maracuja', 'passion fruit'],
  ['açaí', 'acai'],
  ['acai', 'acai'],
  ['abacate', 'avocado'],
  ['coco', 'coconut'],
  ['amendoim', 'peanuts'],
  ['castanha de caju', 'cashew nuts'],
  ['castanha do para', 'brazil nuts'],
  ['castanha', 'nuts'],
  ['nozes', 'walnuts'],
  ['amendoas', 'almonds'],
  ['amêndoas', 'almonds'],
  ['azeite', 'olive oil'],
  ['azeitona', 'olives'],
  ['oleo de coco', 'coconut oil'],
  ['cafe', 'coffee'],
  ['café', 'coffee'],
  ['cha verde', 'green tea'],
  ['chocolate', 'chocolate'],
  ['sorvete', 'ice cream'],
  ['pizza', 'pizza'],
  ['hamburguer', 'hamburger'],
  ['lasanha', 'lasagna'],
]

export function translateFoodQueryToEnglish(query: string): string {
  let text = ' ' + normalizeText(query) + ' '
  // ordenar pelos termos mais longos primeiro
  const sorted = [...PT_EN_TERMS].sort((a, b) => b[0].length - a[0].length)
  for (const [pt, en] of sorted) {
    const npt = ' ' + normalizeText(pt) + ' '
    if (text.includes(npt)) {
      text = text.replace(npt, ' ' + en + ' ')
    }
  }
  text = text.replace(/\s+/g, ' ').trim()
  // Adiciona pista de preparo comum em PT
  const nq = normalizeText(query)
  if (/\b(cozido|cozida|grelhado|grelhada)\b/.test(nq) && !text.includes('cooked')) text += ' cooked'
  else if (/\b(assado|assada)\b/.test(nq) && !text.includes('baked')) text += ' baked'
  else if (/\b(frito|frita)\b/.test(nq) && !text.includes('fried')) text += ' fried'
  else if (/\bcru(a|o)?\b/.test(nq) && !text.includes('raw')) text += ' raw'
  return text || query
}

export function detectUsdaPrepState(description: string, dataType: string): PrepState {
  const d = (description || '').toLowerCase()
  if (dataType === 'Branded') {
    if (/\b(raw|uncooked)\b/.test(d)) return 'raw'
    if (/\b(fried)\b/.test(d)) return 'fried'
    return 'processed'
  }
  if (/\b(raw|fresh|unprepared|dry)\b/.test(d)) {
    if (/\bdry\b/.test(d) && !/\braw\b/.test(d)) return 'dry'
    return 'raw'
  }
  if (/\bfried\b/.test(d)) return 'fried'
  if (/\b(baked|roasted)\b/.test(d)) return 'baked'
  if (/\b(cooked|boiled|steamed|broiled|grilled|simmered)\b/.test(d)) return 'cooked'
  return dataType === 'Branded' ? 'processed' : 'unknown'
}

const USDA_NUTRIENT_MAP: Record<string, string> = {
  '203': 'protein_100g', '1003': 'protein_100g',
  '204': 'fat_100g', '1004': 'fat_100g',
  '205': 'carbs_100g', '1005': 'carbs_100g',
  '291': 'fiber_100g', '1079': 'fiber_100g',
  '269': 'sugars_100g', '2000': 'sugars_100g',
  '307': 'sodium_mg_100g', '1093': 'sodium_mg_100g',
  '606': 'saturated_fat_100g', '1258': 'saturated_fat_100g',
}

const MICRO_MAP: Record<string, { key: string; name: string; unit: string }> = {
  '301': { key: 'calcium_mg', name: 'Cálcio', unit: 'mg' },
  '303': { key: 'iron_mg', name: 'Ferro', unit: 'mg' },
  '304': { key: 'magnesium_mg', name: 'Magnésio', unit: 'mg' },
  '306': { key: 'potassium_mg', name: 'Potássio', unit: 'mg' },
  '309': { key: 'zinc_mg', name: 'Zinco', unit: 'mg' },
  '401': { key: 'vitamin_c_mg', name: 'Vitamina C', unit: 'mg' },
  '320': { key: 'vitamin_a_rae_ug', name: 'Vitamina A (RAE)', unit: 'µg' },
  '324': { key: 'vitamin_d_ug', name: 'Vitamina D', unit: 'µg' },
  '418': { key: 'vitamin_b12_ug', name: 'Vitamina B12', unit: 'µg' },
  '417': { key: 'folate_ug', name: 'Folato', unit: 'µg' },
  '323': { key: 'vitamin_e_mg', name: 'Vitamina E', unit: 'mg' },
}

export interface UsdaMappedFood {
  externalId: string
  description: string
  dataType: string
  brand: string | null
  barcode: string | null
  publishedDate?: string | null
  payload: ExternalFoodPayload
}

export function mapUsdaFoodToPayload(f: any): UsdaMappedFood {
  const nut: Record<string, number | null> = {}
  let kjEnergy: number | null = null
  const minerals: Record<string, number> = {}
  const vitamins: Record<string, number> = {}
  const extraNutrients: { code: string; name: string; amount: number; unit: string }[] = []

  for (const n of f.foodNutrients || []) {
    const num = String(n.nutrientNumber ?? '')
    const nid = n.nutrientId
    const amt = typeof n.value === 'number' ? n.value : typeof n.amount === 'number' ? n.amount : null
    if (amt === null || !Number.isFinite(amt)) continue
    const unit = String(n.unitName || '').toUpperCase()

    // Energia: nutrientId 1008 / number 208 (kcal), ou 2047 (kcal), nunca misturar kJ com kcal
    if (num === '208' || nid === 1008 || (num === '2047' && unit === 'KCAL')) {
      if (unit !== 'KJ' && nut.calories_100g === undefined) nut.calories_100g = Math.round(amt * 10) / 10
      continue
    }
    if ((num === '2048' || nid === 1062) && unit === 'KJ' && kjEnergy === null) {
      kjEnergy = amt
      continue
    }

    const key = USDA_NUTRIENT_MAP[num] || (nid ? USDA_NUTRIENT_MAP[String(nid - 1000 + 200)] : undefined)
    const resolvedKey = key || (String(nid) === '1003' ? 'protein_100g' : String(nid) === '1004' ? 'fat_100g' : String(nid) === '1005' ? 'carbs_100g' : String(nid) === '1079' ? 'fiber_100g' : String(nid) === '1093' ? 'sodium_mg_100g' : undefined)
    if (resolvedKey && nut[resolvedKey] === undefined) {
      let v = amt
      if (resolvedKey === 'sodium_mg_100g' && unit === 'G') v = amt * 1000
      nut[resolvedKey] = Math.round(v * 100) / 100
      continue
    }
    const micro = MICRO_MAP[num] || MICRO_MAP[String(nid === 1087 ? '301' : nid === 1089 ? '303' : nid === 1090 ? '304' : nid === 1092 ? '306' : '')]
    if (micro && Number.isFinite(amt)) {
      if (micro.unit === 'µg' || micro.name.includes('Vitamina')) {
        vitamins[micro.name] = Math.round(amt * 100) / 100
      } else {
        minerals[micro.name] = Math.round(amt * 100) / 100
      }
      extraNutrients.push({ code: num || micro.key, name: micro.name, amount: Math.round(amt * 100) / 100, unit: micro.unit })
    }
  }

  if (nut.calories_100g === undefined || nut.calories_100g === null) {
    if (kjEnergy !== null) nut.calories_100g = Math.round(kJToKcal(kjEnergy) * 10) / 10
    else {
      const p = nut.protein_100g ?? 0
      const c = nut.carbs_100g ?? 0
      const g = nut.fat_100g ?? 0
      nut.calories_100g = p || c || g ? Math.round((p * 4 + c * 4 + g * 9) * 10) / 10 : null
    }
  }

  const desc = f.description || 'Alimento USDA'
  const dataType = f.dataType || 'Foundation'
  const prep = detectUsdaPrepState(desc, dataType)
  const barcode = f.gtinUpc ? String(f.gtinUpc).replace(/\D/g, '') : null

  // Porções oficiais FDC
  const portions: { label: string; weight_g: number }[] = []
  if (Array.isArray(f.foodPortions)) {
    for (const p of f.foodPortions) {
      if (p && typeof p.gramWeight === 'number' && p.gramWeight > 0 && p.gramWeight < 2000) {
        const amt = p.amount ? `${p.amount} ` : ''
        const label = `${amt}${p.modifier || p.portionDescription || p.measureUnit?.name || 'porção'}`.trim()
        portions.push({ label, weight_g: Math.round(p.gramWeight * 10) / 10 })
      }
    }
  }
  if (!portions.length && f.householdServingFullText && f.servingSize && f.servingSizeUnit === 'g') {
    portions.push({ label: f.householdServingFullText, weight_g: Number(f.servingSize) })
  }
  const uniquePortions = portions.filter((p, i, arr) => arr.findIndex((x) => x.weight_g === p.weight_g) === i).slice(0, 8)

  const category = mapUsdaCategory(desc, f.foodCategory?.description || f.wweiaFoodCategory?.wweiaFoodCategoryDescription || '')

  const payload: ExternalFoodPayload = {
    sourceCode: 'USDA',
    externalId: String(f.fdcId),
    name: desc, // nome original preservado (fonte internacional)
    internationalName: desc,
    category,
    brand: f.brandName || f.brandOwner || null,
    barcode,
    calories_100g: nut.calories_100g ?? null,
    protein_100g: nut.protein_100g ?? null,
    carbs_100g: nut.carbs_100g ?? null,
    fat_100g: nut.fat_100g ?? null,
    saturated_fat_100g: nut.saturated_fat_100g ?? null,
    fiber_100g: nut.fiber_100g ?? null,
    sugars_100g: nut.sugars_100g ?? null,
    sodium_mg_100g: nut.sodium_mg_100g ?? null,
    vitamins: Object.keys(vitamins).length ? vitamins : null,
    minerals: Object.keys(minerals).length ? minerals : null,
    serving_size_g: f.servingSize && f.servingSizeUnit === 'g' ? Number(f.servingSize) : uniquePortions[0]?.weight_g ?? 100,
    serving_label: f.householdServingFullText || (uniquePortions[0]?.label ?? '100 g'),
    prep_state: prep,
    country: 'US',
    budget_tier: category === 'meats' || category === 'fish' ? 'medium' : 'medium',
    image_url: null,
    reference_label: `USDA ${dataType} FDC ${f.fdcId}`,
    portions: uniquePortions,
    extraNutrients,
  }
  return {
    externalId: String(f.fdcId),
    description: desc,
    dataType,
    brand: payload.brand ?? null,
    barcode,
    publishedDate: f.publishedDate || null,
    payload,
  }
}

export function mapUsdaCategory(desc: string, catDesc: string): string {
  const t = `${desc} ${catDesc}`.toLowerCase()
  if (t.includes('chicken') || t.includes('turkey')) return 'poultry'
  if (t.includes('beef') || t.includes('pork') || t.includes('veal') || t.includes('lamb')) return 'meats'
  if (t.includes('shrimp') || t.includes('crab') || t.includes('crustacean') || t.includes('lobster')) return 'seafood'
  if (t.includes('salmon') || t.includes('fish') || t.includes('tuna') || t.includes('tilapia')) return 'fish'
  if (t.includes('egg')) return 'eggs'
  if (t.includes('milk') || t.includes('cheese') || t.includes('yogurt')) return 'dairy'
  if (t.includes('bread') || t.includes('rice') || t.includes('pasta') || t.includes('oat') || t.includes('cereal') || t.includes('potato') || t.includes('cassava')) return 'grains'
  if (t.includes('bean') || t.includes('lentil') || t.includes('chickpea') || t.includes('legume') || t.includes('tofu') || t.includes('soy')) return 'legumes'
  if (t.includes('nut') || t.includes('almond') || t.includes('walnut') || t.includes('peanut')) return 'nuts'
  if (t.includes('oil') || t.includes('butter')) return 'oils_fats'
  if (t.includes('fruit') || t.includes('banana') || t.includes('apple') || t.includes('orange')) return 'fruits'
  if (t.includes('vegetable') || t.includes('broccoli') || t.includes('carrot') || t.includes('spinach') || t.includes('lettuce')) return 'vegetables'
  if (t.includes('protein') || t.includes('supplement') || t.includes('whey')) return 'supplements'
  if (t.includes('coffee') || t.includes('juice') || t.includes('beverage') || t.includes('drink')) return 'beverages'
  return 'other'
}

export function getUsdaApiKey(): string {
  return process.env.USDA_API_KEY || 'DEMO_KEY'
}

export async function searchUsdaFoods(query: string, options?: { pageSize?: number; persist?: boolean; forceRefresh?: boolean; dataTypes?: string[] }): Promise<{
  items: FoodItem[]
  totalHits: number
  translatedQuery: string
  fromCache: boolean
}> {
  const pageSize = Math.min(Math.max(options?.pageSize ?? 15, 1), 40)
  const translated = translateFoodQueryToEnglish(query)
  const dataTypes = options?.dataTypes ?? ['Foundation', 'SR Legacy', 'Survey (FNDDS)']
  const cacheKey = `usda:search:v2:${normalizeText(translated)}:${pageSize}:${dataTypes.join(',')}`

  if (!options?.forceRefresh) {
    const cached = await getCached<{ items: any[]; totalHits: number }>(cacheKey)
    if (cached) {
      const items = (await Promise.all(cached.items.map((id) => findFoodById(id, 0)))).filter(Boolean) as FoodItem[]
      if (items.length) {
        return { items, totalHits: cached.totalHits, translatedQuery: translated, fromCache: true }
      }
    }
  }

  const started = Date.now()
  try {
    const key = getUsdaApiKey()
    const res = await fetchWithRetry(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: translated, pageSize, dataType: dataTypes }),
      timeoutMs: 12000,
    }, 2)

    if (res.status === 429) {
      await logSync({ source: 'USDA', operation: 'search', query, status: 'rate_limited', errorMessage: 'HTTP 429 DEMO_KEY rate limit', durationMs: Date.now() - started })
      throw new IntegrationError(
        'Limite de requisições da USDA (429) atingido para a chave DEMO_KEY pública. Os resultados já em cache continuam disponíveis. Para 1.000 req/h gratuitas, gere sua chave em https://fdc.nal.usda.gov/api-key-signup.html e configure USDA_API_KEY no arquivo .env.local.',
        429,
        'USDA_RATE_LIMITED',
      )
    }
    if (!res.ok) {
      await logSync({ source: 'USDA', operation: 'search', query, status: 'error', errorMessage: `HTTP ${res.status}`, durationMs: Date.now() - started })
      throw new IntegrationError(`A API da USDA retornou erro HTTP ${res.status}. Tente novamente em instantes.`, 502, 'USDA_UPSTREAM_ERROR')
    }

    const json = await res.json()
    const foods = Array.isArray(json.foods) ? json.foods : []
    const ids: number[] = []
    for (const f of foods) {
      if (!f.fdcId || !f.description) continue
      const mapped = mapUsdaFoodToPayload(f)
      if (mapped.payload.calories_100g === null) continue
      const { id } = await upsertFoodRecord(mapped.payload)
      ids.push(id)
    }

    await logSync({ source: 'USDA', operation: 'search', query: `${query} -> ${translated}`, status: 'ok', itemsSynced: ids.length, durationMs: Date.now() - started })
    await setCache(cacheKey, { items: ids, totalHits: json.totalHits || ids.length }, 24 * 3600)

    const items = (await Promise.all(ids.map((id) => findFoodById(id, 0)))).filter(Boolean) as FoodItem[]
    // Ordenar genéricos Foundation/SR antes de Branded
    items.sort((a, b) => {
      const ra = String(a.reference_label || '').includes('Branded') ? 1 : 0
      const rb = String(b.reference_label || '').includes('Branded') ? 1 : 0
      return ra - rb
    })
    return { items, totalHits: json.totalHits || items.length, translatedQuery: translated, fromCache: false }
  } catch (err) {
    if (!(err instanceof IntegrationError)) {
      await logSync({ source: 'USDA', operation: 'search', query, status: 'error', errorMessage: String(err).slice(0, 200), durationMs: Date.now() - started })
      throw new IntegrationError('Não foi possível consultar a USDA FoodData Central agora. Use a busca local ou Open Food Facts.', 502, 'USDA_NETWORK_ERROR')
    }
    throw err
  }
}
