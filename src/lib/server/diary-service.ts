import { queryAll, todayStr, parseJson } from '../db/client'
import { findFoodById } from '../db/food-repo'
import { scaleNutrients, sumNutrients } from '../nutrition/engine'
import { calculateRecipe, type RecipeIngredientInput } from '../nutrition/recipes'
import { getCurrentGoal } from './profile-service'

export function getRecipePer100(recipeId: number, userId: number) {
  const recipe = queryAll(`SELECT * FROM recipes WHERE id = ? AND (owner_id = ? OR is_public = 1)`, recipeId, userId)[0] as any
  if (!recipe) return null
  const rows = queryAll(
    `SELECT ri.quantity_g, f.id as food_id, f.name, f.calories_100g, f.protein_100g, f.carbs_100g, f.fat_100g, f.fiber_100g
     FROM recipe_ingredients ri LEFT JOIN food_items f ON f.id = ri.food_id WHERE ri.recipe_id = ?`,
    recipeId,
  ) as any[]
  const ingredients: RecipeIngredientInput[] = rows.map((r) => ({
    foodId: r.food_id,
    foodName: r.name || 'Ingrediente',
    quantityG: Number(r.quantity_g),
    per100: {
      calories_100g: r.calories_100g ?? 0,
      protein_100g: r.protein_100g ?? 0,
      carbs_100g: r.carbs_100g ?? 0,
      fat_100g: r.fat_100g ?? 0,
      fiber_100g: r.fiber_100g ?? 0,
    },
  }))
  const calc = calculateRecipe(ingredients, 1)
  const totalG = Number(recipe.total_weight_g) > 0 ? Number(recipe.total_weight_g) : ingredients.reduce((s, i) => s + i.quantityG, 0)
  const factor = totalG > 0 ? 100 / totalG : 1
  return {
    recipe,
    totalWeightG: totalG,
    per100: {
      calories_100g: calc.total.calories * factor,
      protein_100g: calc.total.protein * factor,
      carbs_100g: calc.total.carbs * factor,
      fat_100g: calc.total.fat * factor,
      fiber_100g: (calc.total.fiber || 0) * factor,
    },
  }
}

export function computeRecipeDetail(recipe: any, userId: number) {
  const r = getRecipePer100(recipe.id, userId)
  const servings = Number(recipe.servings || 1)
  const ingredients = queryAll(
    `SELECT ri.*, f.name as food_name, f.calories_100g, f.protein_100g, f.carbs_100g, f.fat_100g
     FROM recipe_ingredients ri LEFT JOIN food_items f ON f.id = ri.food_id WHERE ri.recipe_id = ? ORDER BY ri.id ASC`,
    recipe.id,
  ) as any[]
  const totalWeightG = r ? r.totalWeightG : ingredients.reduce((s, i) => s + Number(i.quantity_g || 0), 0)
  const total = r ? {
    calories: Math.round(r.per100.calories_100g * (totalWeightG / 100) * 10) / 10,
    protein: Math.round(r.per100.protein_100g * (totalWeightG / 100) * 10) / 10,
    carbs: Math.round(r.per100.carbs_100g * (totalWeightG / 100) * 10) / 10,
    fat: Math.round(r.per100.fat_100g * (totalWeightG / 100) * 10) / 10,
  } : { calories: 0, protein: 0, carbs: 0, fat: 0 }
  return {
    ...recipe,
    ingredients,
    totalWeightG: Math.round(totalWeightG * 10) / 10,
    total,
    perServing: {
      calories: Math.round((total.calories / servings) * 10) / 10,
      protein: Math.round((total.protein / servings) * 10) / 10,
      carbs: Math.round((total.carbs / servings) * 10) / 10,
      fat: Math.round((total.fat / servings) * 10) / 10,
    },
    per100: r ? {
      calories: Math.round(r.per100.calories_100g * 10) / 10,
      protein: Math.round(r.per100.protein_100g * 10) / 10,
      carbs: Math.round(r.per100.carbs_100g * 10) / 10,
      fat: Math.round(r.per100.fat_100g * 10) / 10,
    } : null,
  }
}

export function loadDiaryByDate(userId: number, date: string) {
  const meals = queryAll(`SELECT * FROM food_diary WHERE owner_id = ? AND entry_date = ? ORDER BY created_at ASC, id ASC`, userId, date) as any[]
  const result = []
  for (const m of meals) {
    const items = queryAll(`SELECT * FROM food_diary_items WHERE diary_id = ? AND owner_id = ? ORDER BY id ASC`, m.id, userId) as any[]
    const sums = sumNutrients(items.map((it: any) => ({ calories: it.calories || 0, protein: it.protein_g || 0, carbs: it.carbs_g || 0, fat: it.fat_g || 0, fiber: it.fiber_g || 0 })))
    result.push({
      ...m,
      photoUrl: m.photo_id ? `/api/photos/${m.photo_id}` : null,
      items,
      totals: sums,
    })
  }
  const totals = sumNutrients(
    result.flatMap((m) =>
      m.items.map((it: any) => ({
        calories: it.calories || 0,
        protein: it.protein_g || 0,
        carbs: it.carbs_g || 0,
        fat: it.fat_g || 0,
        fiber: it.fiber_g || 0,
      })),
    ),
  )
  const waterRows = queryAll(`SELECT COALESCE(SUM(amount_ml), 0) as total FROM hydration_logs WHERE owner_id = ? AND log_date = ?`, userId, date) as any[]
  const waterMl = Number(waterRows[0]?.total || 0)
  return { date, meals: result, totals, waterMl, goal: getCurrentGoal(userId) }
}

export function buildDiaryItemValues(raw: any, userId: number): any {
  const quantityG = Number(raw.quantityG ?? raw.quantity_g)
  if (!Number.isFinite(quantityG) || quantityG <= 0 || quantityG > 5000) {
    throw new Error('Quantidade em gramas inválida (informe um valor entre 0,1 g e 5.000 g).')
  }

  if (raw.foodId) {
    const food = findFoodById(Number(raw.foodId), userId)
    if (!food) throw new Error(`Alimento ID ${raw.foodId} não encontrado na base nutricional.`)
    const n = scaleNutrients(food, quantityG)
    return {
      foodId: food.id,
      recipeId: null,
      foodName: food.name,
      prepState: food.prep_state,
      quantityG,
      calories: n.calories,
      protein: n.protein,
      carbs: n.carbs,
      fat: n.fat,
      saturatedFat: food.saturated_fat_100g != null ? Math.round(food.saturated_fat_100g * (quantityG / 100) * 10) / 10 : null,
      fiber: n.fiber,
      sodiumMg: n.sodiumMg,
      sourceLabel: food.source_name || food.source_code,
      confidence: raw.confidence !== undefined ? Number(raw.confidence) : null,
    }
  }

  if (raw.recipeId) {
    const r = getRecipePer100(Number(raw.recipeId), userId)
    if (!r) throw new Error('Receita não encontrada.')
    const n = scaleNutrients(r.per100, quantityG)
    return {
      foodId: null,
      recipeId: r.recipe.id,
      foodName: r.recipe.name,
      prepState: 'prepared',
      quantityG,
      calories: n.calories,
      protein: n.protein,
      carbs: n.carbs,
      fat: n.fat,
      saturatedFat: null,
      fiber: n.fiber,
      sodiumMg: null,
      sourceLabel: 'Receita própria calculada',
      confidence: null,
    }
  }

  throw new Error('Cada item do diário precisa estar associado a um alimento real da base (foodId) ou a uma receita (recipeId).')
}

export function insertDiaryMeal(userId: number, paramsIn: {
  entryDate: string
  mealType: string
  mealLabel: string
  photoId?: number | null
  notes?: string | null
  items: { foodId?: number | null; recipeId?: number | null; foodName: string; prepState?: string | null; quantityG: number; calories: number; protein: number; carbs: number; fat: number; fiber?: number | null; confidence?: number | null }[]
}, dbAny?: any): number {
  const db = dbAny ?? requireDb()
  const m = db
    .prepare(`INSERT INTO food_diary (owner_id, entry_date, meal_type, meal_label, photo_id, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`)
    .run(userId, paramsIn.entryDate, paramsIn.mealType, paramsIn.mealLabel, paramsIn.photoId ?? null, paramsIn.notes ? String(paramsIn.notes).slice(0, 500) : null)
  const diaryId = Number(m.lastInsertRowid)
  const ins = db.prepare(
    `INSERT INTO food_diary_items
    (diary_id, owner_id, food_id, recipe_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, fiber_g, source_label, confidence)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  for (const it of paramsIn.items) {
    ins.run(
      diaryId,
      userId,
      it.foodId ?? null,
      it.recipeId ?? null,
      it.foodName,
      it.prepState ?? null,
      it.quantityG,
      it.calories,
      it.protein,
      it.carbs,
      it.fat,
      it.fiber ?? null,
      'Diário alimentar',
      it.confidence ?? null,
    )
  }
  return diaryId
}

function requireDb() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('../db/client') as typeof import('../db/client')).getDb()
}

void todayStr
void parseJson
