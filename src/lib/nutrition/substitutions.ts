/**
 * Substituição inteligente de alimentos — equivalência nutricional real.
 */

import type { FoodItem } from './types'
import { scaleNutrients } from './engine'
import { normalizeText } from './food-search'

export interface UserRestrictions {
  allergies?: string[]
  intolerances?: string[]
  preferences?: string[]
  religiousRestrictions?: string[]
  dislikedFoods?: string[]
  budgetLevel?: 'low' | 'medium' | 'high'
}

const ANIMAL_KEYWORDS = ['frango', 'carne', 'bovina', 'suina', 'porco', 'peixe', 'salmao', 'tilapia', 'atum', 'ovo', 'leite', 'queijo', 'iogurte', 'whey', 'camarao', 'peix', 'pato', 'peru', 'mocotó', 'gelatina', 'caseina', 'lactose']
const MEAT_FISH_KEYWORDS = ['frango', 'carne', 'bovina', 'suina', 'porco', 'peixe', 'salmao', 'tilapia', 'atum', 'camarao', 'pato', 'peru', 'frutos do mar']

/** Verifica se um alimento é proibido pelas restrições, alergias ou preferências do atleta. */
export function isFoodForbidden(food: FoodItem, restrictions: UserRestrictions): { forbidden: boolean; reason?: string } {
  const text = normalizeText(`${food.name} ${food.international_name || ''} ${food.category} ${(food.tags ?? []).join(' ')} ${(food.allergens ?? []).join(' ')}`)
  const tags = (food.allergens ?? []).map(normalizeText)
  const plainTags = (food.tags ?? []).map(normalizeText)

  // 1. Alergias e intolerâncias — regra dura
  for (const allergen of [...(restrictions.allergies ?? []), ...(restrictions.intolerances ?? [])]) {
    const key = normalizeText(allergen)
    if (!key) continue
    const allergenSynonyms: Record<string, string[]> = {
      amendoim: ['amendoim', 'peanut', 'pasta de amendoim'],
      leite: ['leite', 'lactose', 'laticinio', 'whey', 'caseina', 'milk', 'queijo', 'iogurte'],
      lactose: ['leite', 'lactose', 'laticinio', 'queijo', 'iogurte', 'milk'],
      ovo: ['ovo', 'ovos', 'albumina', 'egg'],
      ovos: ['ovo', 'ovos', 'albumina', 'egg'],
      glúten: ['gluten', 'trigo', 'farinha de trigo', 'pao', 'macarrao', 'cevada', 'centeio', 'malte'],
      gluten: ['gluten', 'trigo', 'farinha de trigo', 'pao', 'macarrao', 'cevada', 'centeio', 'malte'],
      trigo: ['trigo', 'gluten', 'pao', 'macarrao'],
      soja: ['soja', 'tofu', 'proteina texturizada', 'shoyu'],
      frutos_do_mar: ['camarao', 'lagosta', 'ostra', 'mexilhao', 'marisc', 'crustaceo', 'peixe', 'salmao', 'tilapia', 'atum'],
      crustaceos: ['camarao', 'lagosta', 'ostra', 'mexilhao', 'marisc', 'crustaceo'],
      peixe: ['peixe', 'salmao', 'tilapia', 'atum', 'sardinha', 'merluza', 'bacalhau'],
      castanhas: ['castanha', 'noz', 'amendoa', 'avela', 'oleaginos', 'nuts'],
      nuts: ['castanha', 'noz', 'amendoa', 'avela', 'oleaginos', 'amendoim'],
      tomate: ['tomate'],
      banana: ['banana'],
    }
    const variants = allergenSynonyms[key] ?? [key]
    if (variants.some((v) => text.includes(v) || tags.some((t) => t.includes(v)))) {
      return { forbidden: true, reason: `Contém alérgeno/restrito: ${allergen}` }
    }
  }

  // 2. Preferências dietéticas (vegetariano, vegano, pescetariano)
  const prefs = (restrictions.preferences ?? []).map(normalizeText)
  if (prefs.some((p) => p === 'vegan' || p === 'vegano' || p === 'vegana')) {
    if (ANIMAL_KEYWORDS.some((k) => text.includes(k)) || plainTags.includes('animal') || plainTags.includes('lacteo') || plainTags.includes('ovo')) {
      return { forbidden: true, reason: 'Incompatível com dieta vegana' }
    }
  }
  if (prefs.some((p) => p === 'vegetarian' || p === 'vegetariano' || p === 'vegetariana')) {
    if (MEAT_FISH_KEYWORDS.some((k) => text.includes(k)) || plainTags.includes('carne') || plainTags.includes('peixe')) {
      return { forbidden: true, reason: 'Incompatível com dieta vegetariana' }
    }
  }
  if (prefs.some((p) => p === 'pescatarian' || p === 'pescetariano')) {
    const isMeat = ['frango', 'carne', 'bovina', 'suina', 'porco', 'pato', 'peru'].some((k) => text.includes(k))
    if (isMeat) return { forbidden: true, reason: 'Incompatível com dieta pescetariana' }
  }

  // 3. Restrições religiosas (normaliza mantendo códigos no_pork / no_beef)
  const relRaw = (restrictions.religiousRestrictions ?? []).map((r) => String(r).toLowerCase().trim())
  const relNorm = (restrictions.religiousRestrictions ?? []).map(normalizeText)
  const hasRel = (code: string, human: string) =>
    relRaw.includes(code) || relRaw.includes(human) || relNorm.includes(human) || relNorm.includes(code.replace(/_/g, ' '))
  const isPork = text.includes('porco') || text.includes('suina') || text.includes('suino') || text.includes('bacon') || text.includes('presunto') || text.includes('lombo suino') || text.includes('pork')
  const isAlcohol = text.includes('cerveja') || text.includes('vinho') || text.includes('alcool')
  if (hasRel('no_pork', 'sem porco') || hasRel('halal', 'halal') || hasRel('kosher', 'kosher')) {
    if (isPork) return { forbidden: true, reason: 'Restrição religiosa: carne suína não permitida' }
  }
  if (hasRel('halal', 'halal') && isAlcohol) return { forbidden: true, reason: 'Restrição halal: álcool não permitido' }
  if (hasRel('no_beef', 'sem carne bovina')) {
    if (text.includes('bovin') || text.includes('patinho') || text.includes('alcatra') || text.includes('acém') || text.includes('acem') || text.includes('beef') || text.includes('sirloin')) {
      return { forbidden: true, reason: 'Restrição: carne bovina não consumida' }
    }
  }
  if (hasRel('kosher', 'kosher') && text.includes('camarao')) {
    return { forbidden: true, reason: 'Restrição kosher: crustáceos não permitidos' }
  }

  // 4. Alimentos que o usuário não deseja consumir
  for (const disliked of restrictions.dislikedFoods ?? []) {
    const d = normalizeText(disliked)
    if (d.length >= 3 && text.includes(d)) {
      return { forbidden: true, reason: `Alimento evitado por preferência: ${disliked}` }
    }
  }

  return { forbidden: false }
}

export interface SubstitutionCandidate {
  food: FoodItem
  grams: number
  score: number
  similarityPct: number
  nutrition: ReturnType<typeof scaleNutrients>
  deltaCaloriesPct: number
  deltaProteinG: number
  reason: string
}

/**
 * Encontra alternativas nutricionalmente equivalentes, priorizando a mesma categoria/role
 * e respeitando 100% das restrições do atleta.
 */
export function findSubstitutions(
  target: FoodItem,
  quantityG: number,
  catalog: FoodItem[],
  restrictions: UserRestrictions = {},
  limit = 5,
): SubstitutionCandidate[] {
  const targetNut = scaleNutrients(target, quantityG)
  const targetPrep = target.prep_state
  const out: SubstitutionCandidate[] = []

  for (const cand of catalog) {
    if (cand.id === target.id) continue
    if (cand.calories_100g == null || cand.protein_100g == null) continue

    const check = isFoodForbidden(cand, restrictions)
    if (check.forbidden) continue

    // Pré-filtro: pertencer a grupo macro similar (mesma categoria ampla ou perfil proteico/carbo parecido)
    const sameCategory = cand.category === target.category
    const similarProteinProfile =
      target.protein_100g !== null &&
      Math.abs(cand.protein_100g - target.protein_100g) <= Math.max(4, target.protein_100g * 0.25) &&
      Math.abs(cand.carbs_100g ?? 0 - (target.carbs_100g ?? 0)) <= 15
    const similarCarbProfile =
      (target.carbs_100g ?? 0) > 15 &&
      Math.abs((cand.carbs_100g ?? 0) - (target.carbs_100g ?? 0)) <= Math.max(5, (target.carbs_100g ?? 0) * 0.3) &&
      cand.protein_100g < 15

    if (!sameCategory && !similarProteinProfile && !similarCarbProfile) continue

    // Resolver gramas da substituição para melhor aproximação calórica e proteica
    // Peso da proximidade depende da categoria: proteínas -> foco em proteína; carboidratos -> foco em carbo+kcal
    let bestGrams = quantityG
    let bestErr = Infinity
    const kcalPerG = (cand.calories_100g || 1) / 100
    const protPerG = (cand.protein_100g || 0) / 100

    // Amostragem de gramas ao redor de uma faixa plausível (5g a 600g, passo 5g)
    const minG = target.category === 'oils_fats' || cand.category === 'oils_fats' ? 2 : 10
    const maxG = target.category === 'oils_fats' || cand.category === 'oils_fats' ? 60 : 600
    const startG = Math.max(minG, Math.min(maxG, Math.round(((targetNut.calories / (cand.calories_100g || 1)) * 100) / 5) * 5))

    for (let g = Math.max(minG, startG - 100); g <= Math.min(maxG, startG + 100); g += 5) {
      const err =
        Math.abs(g * kcalPerG - targetNut.calories) / Math.max(80, targetNut.calories) * 0.65 +
        Math.abs(g * protPerG - targetNut.protein) / Math.max(8, targetNut.protein) * 0.35 +
        (Math.abs(g - quantityG) / Math.max(30, quantityG)) * 0.08
      if (err < bestErr) {
        bestErr = err
        bestGrams = g
      }
    }

    const nut = scaleNutrients(cand, bestGrams)
    const calDiffPct = (Math.abs(nut.calories - targetNut.calories) / Math.max(50, targetNut.calories)) * 100
    const protDiffG = Math.abs(nut.protein - targetNut.protein)
    const carbDiffG = Math.abs(nut.carbs - targetNut.carbs)
    const fatDiffG = Math.abs(nut.fat - targetNut.fat)

    let score = 100 - calDiffPct * 1.2 - protDiffG * 1.8 - carbDiffG * 0.45 - fatDiffG * 0.8
    if (sameCategory) score += 10
    if (cand.prep_state === targetPrep || (targetPrep === 'cooked' && cand.prep_state === 'prepared')) score += 4
    if (cand.prep_state === 'fried' && targetPrep !== 'fried') score -= 6 // não trocar grelhado por frito

    // Preferência de orçamento
    if (restrictions.budgetLevel === 'low') {
      if (cand.budget_tier === 'low') score += 8
      else if (cand.budget_tier === 'high') score -= 8
    }

    const reasonParts: string[] = []
    if (calDiffPct <= 10) reasonParts.push(`calorias dentro de ${calDiffPct.toFixed(0)}%`)
    if (protDiffG <= 5) reasonParts.push('proteína muito próxima')
    if (sameCategory) reasonParts.push('mesma categoria alimentar')
    if (cand.budget_tier === 'low') reasonParts.push('custo acessível')

    out.push({
      food: cand,
      grams: bestGrams,
      score: Math.round(score * 10) / 10,
      similarityPct: Math.max(0, Math.min(100, Math.round(score))),
      nutrition: nut,
      deltaCaloriesPct: Math.round(((nut.calories - targetNut.calories) / Math.max(50, targetNut.calories)) * 1000) / 10,
      deltaProteinG: Math.round((nut.protein - targetNut.protein) * 10) / 10,
      reason: reasonParts.slice(0, 2).join(' · ') || 'Equivalência nutricional calculada',
    })
  }

  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}
