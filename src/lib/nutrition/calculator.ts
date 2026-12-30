/**
 * Calculadora nutricional — funções puras usadas no cadastro de produtos (rótulo) e receitas.
 * Regras:
 *  - Rótulos brasileiros trazem valores por 100 g/ml OU por porção; aqui tudo é convertido para 100 g/ml.
 *  - Quando o valor energético (kcal) não é informado, é calculado pelos macronutrientes (4/4/9 kcal/g — Atwater).
 *  - Receitas: soma dos ingredientes → total, por 100 g (peso final) e por porção.
 */

export type LabelBasis = 'per100' | 'portion' | 'package'

export interface LabelInput {
  basis: LabelBasis
  /** Tamanho da porção ou conteúdo do pacote em g/ml (usado quando basis != 'per100') */
  basisGrams: number
  kcal: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  saturatedFat?: number | null
  fiber?: number | null
  sugars?: number | null
  sodiumMg?: number | null
}

export interface Per100Values {
  kcal: number
  protein: number
  carbs: number
  fat: number
  saturatedFat: number | null
  fiber: number | null
  sugars: number | null
  sodiumMg: number | null
  /** kcal calculadas pelos macros (4P + 4C + 9G) por 100 g */
  kcalFromMacros: number
  /** diferença percentual entre kcal informada e calculada pelos macros (null quando não há kcal informada) */
  kcalDiffPct: number | null
  /** fator aplicado aos valores do rótulo para chegar a 100 g/ml */
  factor: number
}

const r1 = (n: number) => Math.round(n * 10) / 10
const r0 = (n: number) => Math.round(n)

/** Converte kcal a partir dos macros (Atwater: 4 kcal/g proteína, 4 kcal/g carboidrato, 9 kcal/g gordura). */
export function kcalFromMacros(protein: number | null | undefined, carbs: number | null | undefined, fat: number | null | undefined): number {
  return r0((Number(protein) || 0) * 4 + (Number(carbs) || 0) * 4 + (Number(fat) || 0) * 9)
}

/** Fator multiplicativo para converter os valores informados na base escolhida em valores por 100 g/ml. */
export function factorToPer100(basis: LabelBasis, basisGrams: number): number {
  if (basis === 'per100') return 1
  const g = Number(basisGrams)
  if (!Number.isFinite(g) || g <= 0) return 1
  return 100 / g
}

/** Converte os dados do rótulo (por 100 g, por porção ou por embalagem) em valores por 100 g/ml. */
export function computeLabelPer100(input: LabelInput): Per100Values {
  const factor = factorToPer100(input.basis, input.basisGrams)
  const scaled = (v: number | null | undefined) => (v === null || v === undefined ? null : r1((Number(v) || 0) * factor))
  const protein = scaled(input.protein) ?? 0
  const carbs = scaled(input.carbs) ?? 0
  const fat = scaled(input.fat) ?? 0
  const kcalFromMac = kcalFromMacros(protein, carbs, fat)
  const informedKcal = input.kcal !== null && input.kcal !== undefined && Number(input.kcal) > 0 ? Number(input.kcal) : null
  const kcal = informedKcal !== null ? r0(informedKcal * factor) : kcalFromMac
  const sodium = input.sodiumMg !== null && input.sodiumMg !== undefined ? r0((Number(input.sodiumMg) || 0) * factor) : null
  const diff = informedKcal !== null && kcalFromMac > 0 ? r1(((kcalFromMac - kcal) / kcalFromMac) * 100) : null
  return {
    kcal,
    protein,
    carbs,
    fat,
    saturatedFat: scaled(input.saturatedFat),
    fiber: scaled(input.fiber),
    sugars: scaled(input.sugars),
    sodiumMg: sodium,
    kcalFromMacros: kcalFromMac,
    kcalDiffPct: diff,
    factor,
  }
}

export interface ScaledNutrition {
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

/** Escala valores por 100 g para uma quantidade em gramas. */
export function scalePer100(per100: { calories: number; protein: number; carbs: number; fat: number; fiber?: number | null }, grams: number): ScaledNutrition {
  const f = (Number(grams) || 0) / 100
  return {
    grams: Number(grams) || 0,
    calories: r1((per100.calories || 0) * f),
    protein: r1((per100.protein || 0) * f),
    carbs: r1((per100.carbs || 0) * f),
    fat: r1((per100.fat || 0) * f),
    fiber: r1((per100.fiber || 0) * f),
  }
}

/** Percentual das calorias totais vindo de cada macro (P/C/G). */
export function macroPercents(protein: number, carbs: number, fat: number): { protein: number; carbs: number; fat: number } {
  const total = protein * 4 + carbs * 4 + fat * 9
  if (total <= 0) return { protein: 0, carbs: 0, fat: 0 }
  return {
    protein: r1(((protein * 4) / total) * 100),
    carbs: r1(((carbs * 4) / total) * 100),
    fat: r1(((fat * 9) / total) * 100),
  }
}

export interface RecipeIngredientLike {
  food: { calories_100g: number | null; protein_100g: number | null; carbs_100g: number | null; fat_100g: number | null; fiber_100g?: number | null }
  grams: number
}

export interface RecipeSummary {
  rawWeightG: number
  finalWeightG: number
  servings: number
  servingG: number
  total: ScaledNutrition
  per100: ScaledNutrition
  perServing: ScaledNutrition
  percents: { protein: number; carbs: number; fat: number }
}

/**
 * Calcula a tabela nutricional de uma receita a partir dos ingredientes:
 * total, por 100 g do peso final e por porção.
 */
export function recipeSummary(ingredients: RecipeIngredientLike[], finalWeightG: number | null | undefined, servings: number): RecipeSummary {
  const rawWeightG = r1(ingredients.reduce((s, i) => s + (Number(i.grams) || 0), 0))
  const finalG = Number(finalWeightG) && Number(finalWeightG) > 0 ? Number(finalWeightG) : rawWeightG
  const safeServings = Number(servings) && Number(servings) > 0 ? Number(servings) : 1
  const total: ScaledNutrition = { grams: rawWeightG, calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  for (const ing of ingredients) {
    const n = scalePer100(
      {
        calories: Number(ing.food.calories_100g) || 0,
        protein: Number(ing.food.protein_100g) || 0,
        carbs: Number(ing.food.carbs_100g) || 0,
        fat: Number(ing.food.fat_100g) || 0,
        fiber: Number(ing.food.fiber_100g) || 0,
      },
      ing.grams,
    )
    total.calories = r1(total.calories + n.calories)
    total.protein = r1(total.protein + n.protein)
    total.carbs = r1(total.carbs + n.carbs)
    total.fat = r1(total.fat + n.fat)
    total.fiber = r1(total.fiber + n.fiber)
  }
  const f100 = finalG > 0 ? 100 / finalG : 0
  const per100: ScaledNutrition = {
    grams: 100,
    calories: r0(total.calories * f100),
    protein: r1(total.protein * f100),
    carbs: r1(total.carbs * f100),
    fat: r1(total.fat * f100),
    fiber: r1(total.fiber * f100),
  }
  const perServing: ScaledNutrition = {
    grams: r1(finalG / safeServings),
    calories: r0(total.calories / safeServings),
    protein: r1(total.protein / safeServings),
    carbs: r1(total.carbs / safeServings),
    fat: r1(total.fat / safeServings),
    fiber: r1(total.fiber / safeServings),
  }
  return {
    rawWeightG,
    finalWeightG: finalG,
    servings: safeServings,
    servingG: r1(finalG / safeServings),
    total,
    per100,
    perServing,
    percents: macroPercents(per100.protein, per100.carbs, per100.fat),
  }
}
