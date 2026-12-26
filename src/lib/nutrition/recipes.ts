/**
 * Cálculo nutricional de receitas a partir de ingredientes reais.
 */

import { scaleNutrients, sumNutrients } from './engine'

export interface RecipeIngredientInput {
  foodId: number
  quantityG: number
  foodName: string
  per100: {
    calories_100g: number | null
    protein_100g: number | null
    carbs_100g: number | null
    fat_100g: number | null
    fiber_100g?: number | null
  }
}

export function calculateRecipe(ingredients: RecipeIngredientInput[], servings: number, totalCookedWeightG?: number | null) {
  if (!Number.isFinite(servings) || servings <= 0 || servings > 200) {
    throw new Error('Número de porções inválido.')
  }
  const items = ingredients.map((ing) => {
    if (!Number.isFinite(ing.quantityG) || ing.quantityG <= 0 || ing.quantityG > 10000) {
      throw new Error(`Quantidade inválida para ingrediente ${ing.foodName}.`)
    }
    return scaleNutrients(ing.per100, ing.quantityG)
  })
  const total = sumNutrients(items)
  const s = servings
  return {
    total,
    perServing: {
      calories: Math.round((total.calories / s) * 10) / 10,
      protein: Math.round((total.protein / s) * 10) / 10,
      carbs: Math.round((total.carbs / s) * 10) / 10,
      fat: Math.round((total.fat / s) * 10) / 10,
      fiber: Math.round((total.fiber / s) * 10) / 10,
    },
    cookedWeightPerServingG: totalCookedWeightG ? Math.round((totalCookedWeightG / s) * 10) / 10 : null,
  }
}
