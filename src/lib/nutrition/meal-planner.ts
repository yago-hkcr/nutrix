/**
 * Gerador automático de dietas (determinístico, independente de IA).
 * Seleciona alimentos REAIS do banco de dados do NUTRIX, respeita alergias,
 * preferências, restrições religiosas, orçamento, horários de treino e refeições
 * desejadas, e ajusta gramas até aproximar as metas do motor nutricional.
 */

import type { FoodItem, MealType, NutritionResult, MealSlotTarget } from './types'
import { scaleNutrients, sumNutrients } from './engine'
import { findSubstitutions, isFoodForbidden, type UserRestrictions } from './substitutions'
import { normalizeText } from './food-search'

export interface PlanItemGenerated {
  dayOfWeek: number // 0 para plano diário; 1..7 para semanal (1 = segunda)
  mealType: MealType
  mealLabel: string
  foodId: number
  foodName: string
  prepState: string
  quantityG: number
  calories: number
  proteinG: number
  carbsG: number
  fatG: number
  fiberG: number
  sourceLabel: string
  alternatives: { foodId: number; foodName: string; grams: number; score: number }[]
}

export interface GeneratedPlanResult {
  items: PlanItemGenerated[]
  daysSummary: {
    dayOfWeek: number
    calories: number
    proteinG: number
    carbsG: number
    fatG: number
    targetCalories: number
    deltaCaloriesPct: number
  }[]
  notes: string[]
}

const DAY_LABELS = ['Diário', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo']

/** Papéis funcionais para compor refeições equilibradas. */
type FoodRole = 'protein' | 'carb' | 'protein_carb' | 'veg' | 'fruit' | 'fat' | 'dairy'

function classifyRole(food: FoodItem): FoodRole {
  const cat = String(food.category)
  const name = normalizeText(food.name)
  if (cat === 'vegetables') return 'veg'
  if (cat === 'fruits') return 'fruit'
  if (cat === 'oils_fats' || cat === 'nuts' || cat === 'seeds') return 'fat'
  if (cat === 'dairy' && (food.protein_100g ?? 0) < 12) return 'dairy'
  if (cat === 'poultry' || cat === 'meats' || cat === 'fish' || cat === 'seafood' || cat === 'eggs' || cat === 'supplements') return 'protein'
  if (cat === 'legumes') return 'protein_carb'
  if (cat === 'grains') return 'carb'
  if (cat === 'dairy') return 'protein'
  if ((food.protein_100g ?? 0) >= 12) return 'protein'
  if ((food.carbs_100g ?? 0) >= 15) return 'carb'
  return 'fat'
}

function isCompleteMacroFood(f: FoodItem): boolean {
  return f.calories_100g !== null && f.protein_100g !== null && f.carbs_100g !== null && f.fat_100g !== null
}

/** Combinações estruturadas de papéis por tipo de refeição. */
function blueprintForMeal(mealType: MealType, mealIndex: number): { roles: FoodRole[]; maxFatPenaltyPre?: boolean } {
  switch (mealType) {
    case 'breakfast':
      return mealIndex % 2 === 0
        ? { roles: ['protein', 'carb', 'fruit', 'fat'] }
        : { roles: ['dairy', 'carb', 'fruit', 'protein'] }
    case 'morning_snack':
      return { roles: ['fruit', 'dairy'] }
    case 'lunch':
      return { roles: ['protein', 'carb', 'protein_carb', 'veg', 'fat'] }
    case 'pre_workout':
      return { roles: ['carb', 'fruit', 'dairy'], maxFatPenaltyPre: true }
    case 'post_workout':
      return { roles: ['protein', 'carb'] }
    case 'afternoon_snack':
      return mealIndex % 2 === 0 ? { roles: ['dairy', 'carb', 'fruit'] } : { roles: ['protein', 'fruit', 'fat'] }
    case 'dinner':
      return { roles: ['protein', 'carb', 'veg', 'fat'] }
    case 'supper':
      return { roles: ['dairy', 'fruit'] }
  }
}

function roleCandidates(role: FoodRole, pool: FoodItem[]): FoodItem[] {
  if (role === 'protein_carb') {
    const legumes = pool.filter((f) => String(f.category) === 'legumes')
    if (legumes.length > 0) return legumes
    return pool.filter((f) => classifyRole(f) === 'carb')
  }
  return pool.filter((f) => classifyRole(f) === role || (role === 'dairy' && classifyRole(f) === 'protein' && String(f.category) === 'dairy'))
}

/** PRNG determinístico (mulberry32) para variedade semanal reproduzível. */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function defaultGramsForRole(role: FoodRole, food: FoodItem): number {
  switch (role) {
    case 'protein':
      if (String(food.category) === 'supplements') return 30
      if (String(food.category) === 'eggs') return 100
      if (String(food.category) === 'dairy') return 150
      return 130
    case 'carb':
      if (String(food.category) === 'grains' && (food.prep_state === 'dry' || food.name.toLowerCase().includes('aveia') || food.name.toLowerCase().includes('floco'))) return 40
      if (String(food.name).toLowerCase().includes('pao') && food.prep_state !== 'cooked') return 50
      return 120
    case 'protein_carb' as FoodRole:
      return 80
    case 'veg': return 100
    case 'fruit': return 120
    case 'fat':
      return food.fat_100g && food.fat_100g > 50 ? 8 : 15
    case 'dairy': return 150
    default: return 100
  }
}

function clampGrams(g: number, role: FoodRole, food: FoodItem): number {
  const cat = String(food.category)
  let min = 10
  let max = 500
  if (role === 'fat') {
    min = 2
    max = cat === 'oils_fats' ? 35 : 45
  } else if (role === 'veg') {
    min = 40
    max = 300
  } else if (role === 'fruit') {
    min = 50
    max = 300
  } else if (cat === 'supplements') {
    min = 15
    max = 60
  } else if (cat === 'dairy' && (food.protein_100g ?? 0) < 10) {
    min = 50
    max = 300
  } else {
    min = 25
    max = 450
  }
  const rounded = Math.round(g / 5) * 5
  return Math.max(min, Math.min(max, rounded))
}

/** Ajusta as porções de uma refeição para bater proteína e calorias alvo. */
function fitMealPortions(
  chosen: { role: FoodRole; food: FoodItem; grams: number }[],
  targetP: number,
  targetCal: number,
  preferLowFat: boolean,
) {
  // Encontrar principal fonte de proteína (não vegetal/fruta/gordura) e principal fonte de carbo
  const proteinIdx = chosen.findIndex((c) => c.role === 'protein' || c.role === ('protein_carb' as FoodRole))
  const carbIdx = chosen.findIndex((c) => c.role === 'carb' || (c.role === 'dairy' && c.food.carbs_100g && c.food.carbs_100g > 8))
  const secondCarbIdx = chosen.findIndex((c, i) => i !== carbIdx && (c.role === 'carb' || c.role === 'fruit'))

  for (let iter = 0; iter < 12; iter++) {
    const nuts = chosen.map((c) => scaleNutrients(c.food, c.grams))
    const tot = sumNutrients(nuts)

    // Ajuste de proteína na fonte proteica principal (limitado a ±20g por passo)
    if (proteinIdx >= 0 && Math.abs(targetP - tot.protein) > 4) {
      const pFood = chosen[proteinIdx].food
      // Piso de 0,02 g de proteína por grama evita divisão por zero em alimentos sem proteína (ex.: óleos)
      const pPerG = Math.max(0.02, (pFood.protein_100g ?? 10) / 100)
      const deltaP = Math.max(-25, Math.min(25, targetP - tot.protein))
      chosen[proteinIdx].grams = clampGrams(chosen[proteinIdx].grams + deltaP / pPerG, chosen[proteinIdx].role, pFood)
    }

    // Ajuste calórico nos carboidratos
    const currentCal = sumNutrients(chosen.map((c) => scaleNutrients(c.food, c.grams))).calories
    const calErr = targetCal - currentCal
    if (Math.abs(calErr) > 15 && carbIdx >= 0) {
      const cFood = chosen[carbIdx].food
      const kcalPerG = Math.max(0.2, (cFood.calories_100g ?? 100) / 100)
      const deltaG = Math.max(-40, Math.min(40, calErr / kcalPerG))
      chosen[carbIdx].grams = clampGrams(chosen[carbIdx].grams + deltaG, chosen[carbIdx].role, cFood)
    } else if (Math.abs(calErr) > 20 && secondCarbIdx >= 0) {
      const cFood = chosen[secondCarbIdx].food
      const kcalPerG = Math.max(0.2, (cFood.calories_100g ?? 80) / 100)
      chosen[secondCarbIdx].grams = clampGrams(chosen[secondCarbIdx].grams + calErr / kcalPerG, chosen[secondCarbIdx].role, cFood)
    } else {
      break
    }
    void preferLowFat
  }
}

export interface GeneratePlanParams {
  scope: 'daily' | 'weekly'
  nutrition: NutritionResult
  athlete: {
    age: number
    mealsPerDay: number
    desiredMeals?: MealType[]
    allergies?: string[]
    intolerances?: string[]
    preferences?: string[]
    religiousRestrictions?: string[]
    dislikedFoods?: string[]
    budgetLevel?: 'low' | 'medium' | 'high'
  }
  catalog: FoodItem[]
  startDate: string
  seed?: number
}

export function generateMealPlan(params: GeneratePlanParams): GeneratedPlanResult {
  if (!params.nutrition.prescriptionAllowed) {
    throw new Error(
      'Geração automática de dieta bloqueada por segurança clínica (menoridade, gestação, histórico de transtorno alimentar ou condição protegida). Procure um nutricionista para um plano individualizado.',
    )
  }

  const restrictions: UserRestrictions = {
    allergies: params.athlete.allergies,
    intolerances: params.athlete.intolerances,
    preferences: params.athlete.preferences,
    religiousRestrictions: params.athlete.religiousRestrictions,
    dislikedFoods: params.athlete.dislikedFoods,
    budgetLevel: params.athlete.budgetLevel,
  }

  // Filtrar pool de alimentos elegíveis e com dados macro completos.
  // O gerador automático usa apenas categorias de alimentos naturais/básicos: industrializados,
  // bebidas, fast food, refeições prontas e itens em cache de fontes externas (tag off_product)
  // continuam disponíveis no catálogo, no diário e no scanner, mas não entram nas refeições geradas.
  const CATEGORIAS_PLANEJAVEIS = new Set(['meats', 'poultry', 'fish', 'seafood', 'eggs', 'fruits', 'vegetables', 'grains', 'legumes', 'dairy', 'nuts', 'seeds', 'oils_fats'])
  const eligible = params.catalog.filter(
    (f) =>
      isCompleteMacroFood(f) &&
      !isFoodForbidden(f, restrictions).forbidden &&
      CATEGORIAS_PLANEJAVEIS.has(String(f.category)) &&
      String(f.source_code) !== 'OFF' &&
      String(f.prep_state) !== 'unknown' &&
      !(Array.isArray(f.tags) && (f.tags.includes('industrializado') || f.tags.includes('off_product'))),
  )

  const notes: string[] = []
  if (eligible.length < 8) {
    throw new Error('Base de alimentos elegível insuficiente para gerar uma dieta variada respeitando todas as suas restrições. Verifique restrições muito amplas ou importe mais alimentos.')
  }

  const days = params.scope === 'weekly' ? [1, 2, 3, 4, 5, 6, 7] : [0]
  const baseSeed = params.seed ?? 20261225
  const itemsOut: PlanItemGenerated[] = []
  const daysSummary: GeneratedPlanResult['daysSummary'] = []

  const slots: MealSlotTarget[] = params.nutrition.mealDistribution

  for (const dayOfWeek of days) {
    const rng = mulberry32(baseSeed + dayOfWeek * 997)
    const dayItems: PlanItemGenerated[] = []
    const usedMainProteinIds = new Set<number>()
    const usedCarbIds = new Set<number>()

    slots.forEach((slot, slotIdx) => {
      const blueprint = blueprintForMeal(slot.mealType, dayOfWeek + slotIdx)

      const pickForRole = (role: FoodRole): FoodItem | null => {
        const candidates = roleCandidates(role, eligible).filter((f) => f.calories_100g && f.calories_100g > 15)
        // Sem candidatos para o papel (ex.: laticínios para alérgico a leite): omite o componente.
        // Nunca sorteia um alimento aleatório (evita óleo/azeite como "laticínio" ou item de 1.300 kcal).
        if (candidates.length === 0) return null
        // Pontuar candidatos por orçamento, digestibilidade (pré-treino com pouca gordura/fibra) e variedade (evitar repetição)
        const scored = candidates.map((f) => {
          let s = rng() * 20
          if (restrictions.budgetLevel === 'low') {
            if (f.budget_tier === 'low') s += 15
            else if (f.budget_tier === 'high') s -= 15
          }
          if (slot.mealType === 'pre_workout') {
            s -= (f.fat_100g ?? 0) * 1.5
            s -= (f.fiber_100g ?? 0) * 0.8
          }
          if ((role === 'protein' || role === ('protein_carb' as FoodRole)) && usedMainProteinIds.has(f.id)) {
            s -= 18
          }
          if (role === 'carb' && usedCarbIds.has(f.id)) {
            s -= 15
          }
          // Excluir alimentos ultraprocessados e frituras das refeições principais quando houver opção natural
          if (slot.mealType === 'lunch' || slot.mealType === 'dinner' || slot.mealType === 'breakfast') {
            if (String(f.category) === 'processed') s -= 30
            if (f.prep_state === 'fried') s -= 20
          }
          if (String(f.category) === 'beverages') s -= 40
          return { f, s }
        })
        scored.sort((a, b) => b.s - a.s)
        return scored[0].f
      }

      // Evitar duplicar o mesmo alimento exato na mesma refeição
      const chosen: { role: FoodRole; food: FoodItem; grams: number }[] = []
      for (const role of blueprint.roles) {
        if (role === 'protein_carb' && chosen.some((c) => c.role === 'carb' && String(c.food.category) === 'legumes')) continue
        const food = pickForRole(role)
        if (!food) continue
        chosen.push({ role, food, grams: defaultGramsForRole(role, food) })
        if (role === 'protein' || role === 'protein_carb') usedMainProteinIds.add(food.id)
        if (role === 'carb') usedCarbIds.add(food.id)
      }

      fitMealPortions(chosen, slot.proteinG, slot.calories, Boolean(blueprint.maxFatPenaltyPre))

      for (const entry of chosen) {
        // Não duplicar exatamente a mesma linha na mesma refeição: somar gramas se repetido
        const existing = dayItems.find((d) => d.mealType === slot.mealType && d.foodId === entry.food.id)
        const nut = scaleNutrients(entry.food, entry.grams)
        if (existing) {
          const newQty = existing.quantityG + entry.grams
          const reNut = scaleNutrients(entry.food, newQty)
          existing.quantityG = newQty
          existing.calories = reNut.calories
          existing.proteinG = reNut.protein
          existing.carbsG = reNut.carbs
          existing.fatG = reNut.fat
          existing.fiberG = reNut.fiber ?? 0
          continue
        }
        const alts = findSubstitutions(entry.food, entry.grams, eligible, restrictions, 3).map((a) => ({
          foodId: a.food.id,
          foodName: a.food.name,
          grams: a.grams,
          score: a.similarityPct,
        }))
        dayItems.push({
          dayOfWeek,
          mealType: slot.mealType,
          mealLabel: slot.label,
          foodId: entry.food.id,
          foodName: entry.food.name,
          prepState: entry.food.prep_state,
          quantityG: entry.grams,
          calories: nut.calories,
          proteinG: nut.protein,
          carbsG: nut.carbs,
          fatG: nut.fat,
          fiberG: nut.fiber ?? 0,
          sourceLabel: entry.food.source_name || entry.food.source_code,
          alternatives: alts,
        })
      }
    })

    // Ajuste global do dia (2 passadas) para aproximar as metas calóricas e proteicas do dia inteiro
    const targetDayCal = params.nutrition.macroCalories
    const targetDayP = params.nutrition.macros.protein.grams
    const foodMap = new Map(params.catalog.map((f) => [f.id, f]))
    for (let pass = 0; pass < 3; pass++) {
      const daySum = sumNutrients(dayItems.map((d) => ({ calories: d.calories, protein: d.proteinG, carbs: d.carbsG, fat: d.fatG, fiber: d.fiberG })))
      const pErr = targetDayP - daySum.protein
      const calErr = targetDayCal - daySum.calories

      if (Math.abs(calErr) > targetDayCal * 0.04) {
        // Ajustar alimentos ricos em carboidrato (refeições principais)
        const carbItems = dayItems.filter((d) => {
          const f = foodMap.get(d.foodId)
          return f && (f.carbs_100g ?? 0) >= 18 && f.category !== 'processed'
        })
        const totalCarbGrams = carbItems.reduce((a, b) => a + b.quantityG, 0) || 1
        for (const ci of carbItems) {
          const f = foodMap.get(ci.foodId)!
          const share = ci.quantityG / totalCarbGrams
          const deltaKcal = calErr * share * 0.85
          const newG = clampGrams(ci.quantityG + deltaKcal / ((f.calories_100g || 100) / 100), 'carb', f)
          const n = scaleNutrients(f, newG)
          ci.quantityG = newG
          ci.calories = n.calories
          ci.proteinG = n.protein
          ci.carbsG = n.carbs
          ci.fatG = n.fat
          ci.fiberG = n.fiber ?? 0
        }
      }

      if (Math.abs(pErr) > 12 && pass < 2) {
        const pItems = dayItems.filter((d) => {
          const f = foodMap.get(d.foodId)
          return f && (f.protein_100g ?? 0) >= 15 && (String(f.category) === 'poultry' || String(f.category) === 'meats' || String(f.category) === 'fish')
        })
        if (pItems.length > 0) {
          const perItemDeltaP = pErr / pItems.length
          for (const pi of pItems) {
            const f = foodMap.get(pi.foodId)!
            const newG = clampGrams(pi.quantityG + perItemDeltaP / ((f.protein_100g || 20) / 100), 'protein', f)
            const n = scaleNutrients(f, newG)
            pi.quantityG = newG
            pi.calories = n.calories
            pi.proteinG = n.protein
            pi.carbsG = n.carbs
            pi.fatG = n.fat
            pi.fiberG = n.fiber ?? 0
          }
        }
      }
    }

    const totals = sumNutrients(dayItems.map((d) => ({ calories: d.calories, protein: d.proteinG, carbs: d.carbsG, fat: d.fatG, fiber: d.fiberG })))
    daysSummary.push({
      dayOfWeek,
      calories: Math.round(totals.calories),
      proteinG: Math.round(totals.protein * 10) / 10,
      carbsG: Math.round(totals.carbs * 10) / 10,
      fatG: Math.round(totals.fat * 10) / 10,
      targetCalories: targetDayCal,
      deltaCaloriesPct: Math.round(((totals.calories - targetDayCal) / targetDayCal) * 1000) / 10,
    })
    itemsOut.push(...dayItems)
  }

  notes.push(`Plano gerado deterministicamente pelo motor nutricional do NUTRIX com ${eligible.length} alimentos elegíveis reais da base.`)
  notes.push('Todas as alergias, intolerâncias, preferências e restrições informadas foram aplicadas como filtros obrigatórios.')
  notes.push('Use a função de substituição em qualquer item para ver alternativas nutricionalmente equivalentes; os totais são recalculados automaticamente.')

  return { items: itemsOut, daysSummary, notes }
}
