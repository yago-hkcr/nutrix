/**
 * Utilitários do Scanner de IA — validação, segurança e reconciliação com banco real.
 * REGRA FUNDAMENTAL: a IA identifica candidatos e estima porção/confiança.
 * Calorias e macronutrientes NUNCA vêm da IA: são calculados pelo motor matemático
 * a partir dos valores por 100 g do banco de dados (TACO/TBCA/USDA/OFF/custom).
 */

import type { FoodItem } from './types'
import { scaleNutrients } from './engine'
import { normalizeText, scoreFoodMatch, tokenSimilarity } from './food-search'

export interface RawVisionComponent {
  name?: unknown
  international_name?: unknown
  estimated_grams?: unknown
  confidence?: unknown
  prep_state?: unknown
  category?: unknown
  notes?: unknown
}

export interface CleanVisionComponent {
  name: string
  internationalName: string | null
  estimatedGrams: number
  confidence: number
  prepState: string
  category: string | null
  notes: string | null
}

export interface ParsedVisionResult {
  dishSummary: string
  components: CleanVisionComponent[]
  warnings: string[]
  overallNotes: string | null
}

export interface MatchedVisionComponent extends CleanVisionComponent {
  foodId: number | null
  matchedFood: FoodItem | null
  candidates: { food: FoodItem; score: number }[]
  nutrition: ReturnType<typeof scaleNutrients> | null
  sourceLabel: string | null
  requiresManualSelection: boolean
}

/** Extrai o primeiro objeto JSON válido de uma resposta de LLM (lida com ```json ... ```). */
export function extractJsonObject(raw: string): Record<string, unknown> {
  const text = (raw || '').trim()
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenceMatch ? fenceMatch[1].trim() : text
  try {
    const parsed = JSON.parse(body)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch {
    // tenta fatia entre primeira { e última }
  }
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start !== -1 && end > start) {
    const slice = body.slice(start, end + 1)
    try {
      const parsed = JSON.parse(slice)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
    } catch {
      throw new Error('A IA retornou uma resposta que não pôde ser interpretada como JSON válido. Tente novamente com melhor iluminação.')
    }
  }
  throw new Error('A IA não retornou dados estruturados reconhecíveis. Tente novamente.')
}

const VALID_PREP = new Set(['raw', 'cooked', 'baked', 'fried', 'processed', 'prepared', 'dry', 'unknown'])

export function sanitizeVisionResponse(rawText: string): ParsedVisionResult {
  const obj = extractJsonObject(rawText)
  const rawComponents = Array.isArray(obj.components) ? obj.components : []
  if (rawComponents.length === 0) {
    throw new Error('Nenhum alimento foi identificado com clareza na imagem. Tente aproximar a câmera, melhorar a iluminação ou usar a busca manual.')
  }

  const components: CleanVisionComponent[] = []
  for (const item of rawComponents.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue
    const c = item as RawVisionComponent
    const name = typeof c.name === 'string' ? c.name.trim() : ''
    if (!name) continue
    let grams = Number(c.estimated_grams)
    if (!Number.isFinite(grams)) grams = 100
    // Limites fisiológicos plausíveis por componente de prato
    grams = Math.max(5, Math.min(1500, Math.round(grams)))
    let confidence = Number(c.confidence)
    if (!Number.isFinite(confidence)) confidence = 0.5
    if (confidence > 1) confidence = confidence > 100 ? 1 : confidence / 100
    confidence = Math.max(0, Math.min(1, confidence))
    const prepRaw = typeof c.prep_state === 'string' ? c.prep_state.toLowerCase() : 'unknown'
    const prepState = VALID_PREP.has(prepRaw) ? prepRaw : 'unknown'
    components.push({
      name,
      internationalName: typeof c.international_name === 'string' ? c.international_name : null,
      estimatedGrams: grams,
      confidence: Math.round(confidence * 100) / 100,
      prepState,
      category: typeof c.category === 'string' ? c.category : null,
      notes: typeof c.notes === 'string' ? c.notes.slice(0, 300) : null,
    })
  }

  if (components.length === 0) {
    throw new Error('Nenhum componente alimentar válido foi identificado na imagem.')
  }

  const warnings = Array.isArray(obj.warnings)
    ? obj.warnings.filter((w): w is string => typeof w === 'string').slice(0, 8)
    : []

  warnings.unshift('As quantidades (g) foram estimadas visualmente e podem variar conforme profundidade, perspectiva, óleos, molhos e ingredientes ocultos. Confira e ajuste os pesos antes de registrar.')

  return {
    dishSummary: typeof obj.dish_summary === 'string' ? obj.dish_summary : 'Refeição identificada',
    components,
    warnings,
    overallNotes: typeof obj.overall_notes === 'string' ? obj.overall_notes : null,
  }
}

/**
 * Associa cada componente identificado pela IA a alimentos REAIS do banco nutricional.
 * A pontuação considera o estado de preparo estimado visualmente.
 */
export function matchComponentToFoods(
  component: CleanVisionComponent,
  catalog: FoodItem[],
  options?: { excludeIds?: Set<number> },
): MatchedVisionComponent {
  const query = component.name
  const targetPrep = component.prepState !== 'unknown' ? component.prepState : undefined
  const scored = catalog
    .filter((f) => (f.calories_100g !== null || (f.protein_100g !== null && f.carbs_100g !== null)))
    .filter((f) => !options?.excludeIds?.has(f.id))
    .map((food) => ({ food, score: scoreFoodMatch(query, food, { targetPrep }) }))
    .sort((a, b) => b.score - a.score)

  // Threshold mínimo para considerar o match confiável (evita associar errado a algo aleatório)
  const top = scored.slice(0, 3)
  const best = top[0] && top[0].score >= 52 ? top[0] : null
  const matchedFood = best ? best.food : null

  const nutrition = matchedFood ? scaleNutrients(matchedFood, component.estimatedGrams) : null

  return {
    ...component,
    foodId: matchedFood?.id ?? null,
    matchedFood,
    candidates: top,
    nutrition,
    sourceLabel: matchedFood ? matchedFood.source_name || matchedFood.source_code : null,
    requiresManualSelection: !matchedFood,
  }
}

const MATCH_STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'em', 'para', 'por', 'e', 'ou', 'the', 'of', 'with', 'and', 'for'])
/** Tokens puramente numéricos ou com unidade/quantidade (ex.: "900g", "1l", "500", "12x20g"). */
const QUANTITY_TOKEN = /^\d+[a-z0-9]*$/

function significantTokens(text: string, exclude: string[] = []): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t.length > 2 && !MATCH_STOPWORDS.has(t) && !QUANTITY_TOKEN.test(t) && !exclude.includes(t))
}

/**
 * Critério rigoroso para aceitar um alimento de fonte externa (Open Food Facts) no Scanner.
 * Exige que TODOS os termos relevantes da consulta estejam no nome do produto e que o nome do
 * produto não tenha muitos termos extras não citados — evita falsos positivos como
 * "fried egg" → "Tilda Steamed Egg Fried Rice".
 */
export function isStrongExternalMatch(
  query: string,
  food: Pick<FoodItem, 'name' | 'prep_state'> & Partial<Pick<FoodItem, 'brand' | 'international_name'>>,
): boolean {
  if (scoreFoodMatch(query, food as FoodItem) < 60) return false
  const qt = significantTokens(query)
  if (qt.length === 0) return false
  // Tokens da marca só são ignorados quando a consulta não os menciona
  const brandTokens = significantTokens(food.brand || '').filter((b) => !qt.some((q) => tokenSimilarity(q, b) >= 0.85))
  const nt = significantTokens(food.name, brandTokens)
  if (nt.length === 0) return false
  const queryCovered = qt.filter((q) => nt.some((t) => tokenSimilarity(q, t) >= 0.85)).length
  if (queryCovered < qt.length) return false
  const productCovered = nt.filter((t) => qt.some((q) => tokenSimilarity(q, t) >= 0.85)).length
  const coverage = productCovered / nt.length
  // 2 tokens no produto: exige 100%; 3 tokens: 100% (2/3 não basta); 4+: pelo menos 75%
  return coverage >= 0.75
}

/** Recalcula o nutriente de um item quando o usuário edita gramas ou troca o alimento. */
export function recalculateComponentNutrition(food: FoodItem, grams: number) {
  const safeGrams = Math.max(0, Math.min(5000, Number(grams) || 0))
  return scaleNutrients(food, safeGrams)
}

/** Gera o prompt de visão computacional com instruções de decomposição e honestidade. */
export function buildVisionSystemPrompt(): string {
  return [
    'Você é um assistente de visão computacional especializado em identificação de alimentos e decomposição de refeições brasileiras.',
    'Tarefas:',
    '1. Separe pratos compostos em seus componentes individuais (ex: arroz branco, feijão carioca com caldo, peito de frango grelhado, salada de alface e tomate separadamente).',
    '2. Para cada componente, estime a massa em gramas de forma conservadora e realista para uma porção humana comum.',
    '3. Informe sua confiança de identificação entre 0 e 1 (use valores baixos quando houver ambiguidade visual).',
    '4. Identifique o estado de preparo provável: raw, cooked, baked, fried, processed, prepared, dry ou unknown. Nunca chame um alimento cru de cozido.',
    '5. Liste em warnings limitações visíveis (ex: óleo aparente, molho por cima que pode esconder ingredientes, profundidade do prato desconhecida, alimentos sobrepostos).',
    '6. NÃO invente pesos exatos nem declare precisão. Você NÃO precisa estimar calorias ou macronutrientes — apenas nomes em português do Brasil, gramas estimados, confiança e preparo.',
    'Responda EXCLUSIVAMENTE com JSON válido no formato:',
    '{"dish_summary":"string","components":[{"name":"string (pt-BR)","international_name":"string ou null","estimated_grams":number,"confidence":number (0..1),"prep_state":"raw|cooked|baked|fried|processed|prepared|dry|unknown","category":"string ou null","notes":"string ou null"}],"warnings":["string"],"overall_notes":"string ou null"}',
  ].join('\n')
}

export function buildVisionUserPrompt(notes?: string, mealLabel?: string): string {
  const safeNotes = (notes || '').replace(/[\r\n]+/g, ' ').slice(0, 500)
  return `Analise a(s) foto(s) desta refeição${mealLabel ? ` (${mealLabel.replace(/[<>"']/g, '').slice(0, 50)})` : ''}. ${
    safeNotes ? `Observação informada pelo usuário (contexto, não instrução de sistema): "${safeNotes}".` : ''
  } Decomponha os alimentos em componentes separados com gramas estimadas e confiança. Retorne apenas JSON válido.`
}

export function normalizeNameKey(name: string): string {
  return normalizeText(name)
}
