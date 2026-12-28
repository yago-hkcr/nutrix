import { queryAll, queryOne, runSql, parseJson, withTransaction, todayStr, params } from '../db/client'
import { findFoodById, getAllVisibleFoods } from '../db/food-repo'
import { scaleNutrients, sumNutrients } from '../nutrition/engine'
import { generateMealPlan, type GeneratedPlanResult } from '../nutrition/meal-planner'
import { findSubstitutions } from '../nutrition/substitutions'
import type { AthleteInput, MealType } from '../nutrition/types'
import { getProfile } from './profile-service'

export function mapPlanRow(row: any) {
  if (!row) return null
  return {
    ...row,
    mealsConfig: parseJson(row.meals_config_json, []),
    daysSummary: parseJson(row.days_summary_json, []),
    meta: parseJson(row.generation_meta_json, {}),
  }
}

export async function loadPlanFull(planId: number, userId: number) {
  const [planRow, rawItems] = await Promise.all([
    queryOne(`SELECT * FROM meal_plans WHERE id = ? AND owner_id = ?`, planId, userId) as Promise<any>,
    queryAll(`SELECT * FROM meal_plan_items WHERE plan_id = ? ORDER BY day_of_week ASC, sort_order ASC, id ASC`, planId) as Promise<any[]>,
  ])
  if (!planRow) return null
  const items = rawItems.map((it) => ({
    ...it,
    alternatives: parseJson<any[]>(it.alternatives_json, []),
    photoUrl: null,
  }))

  const dayNumbers = Array.from(new Set(items.map((i) => i.day_of_week))).sort((a, b) => a - b)
  const DAY_LABELS = ['Plano diário', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo']
  const days = (dayNumbers.length ? dayNumbers : [0]).map((d) => {
    const dayItems = items.filter((i) => i.day_of_week === d)
    return {
      dayOfWeek: d,
      label: planRow.scope === 'weekly' ? DAY_LABELS[d] || `Dia ${d}` : 'Dia',
      items: dayItems,
      totals: sumNutrients(dayItems.map((it) => ({ calories: it.calories, protein: it.protein_g, carbs: it.carbs_g, fat: it.fat_g, fiber: it.fiber_g || 0 }))),
    }
  })

  const plan = mapPlanRow(planRow)
  const shopping = await buildShoppingList(planId, userId)
  return { plan, items, days, shopping }
}

export async function buildShoppingList(planId: number, userId: number) {
  const plan = (await queryOne(`SELECT id, scope FROM meal_plans WHERE id = ? AND owner_id = ?`, planId, userId)) as any
  if (!plan) return []
  const [rows, checks] = await Promise.all([
    queryAll(
      `SELECT mpi.food_id, mpi.food_name, SUM(mpi.quantity_g) as total_g
       FROM meal_plan_items mpi
       WHERE mpi.plan_id = ? AND mpi.food_id IS NOT NULL
       GROUP BY mpi.food_id
       ORDER BY mpi.food_name ASC`,
      planId,
    ) as Promise<any[]>,
    queryAll(`SELECT item_key, checked FROM shopping_checks WHERE owner_id = ? AND plan_id = ?`, userId, planId) as Promise<any[]>,
  ])
  const checkMap = new Map(checks.map((c) => [c.item_key, Boolean(c.checked)]))

  // Metadados dos alimentos em uma única consulta (evita N+1)
  const foodIds = rows.map((r) => Number(r.food_id))
  const foodMap = new Map<number, any>()
  if (foodIds.length) {
    const placeholders = foodIds.map(() => '?').join(', ')
    const foods = (await queryAll(
      `SELECT f.id, f.category, f.unit_weight_g, f.prep_state, f.serving_size_g, s.code as source_code
       FROM food_items f JOIN food_sources s ON s.id = f.source_id WHERE f.id IN (${placeholders})`,
      ...foodIds,
    )) as any[]
    for (const f of foods) foodMap.set(Number(f.id), f)
  }

  const groups: Record<string, any[]> = {}
  const catLabels: Record<string, string> = {
    meats: 'Carnes', poultry: 'Frangos e aves', fish: 'Peixes', seafood: 'Frutos do mar', fruits: 'Frutas',
    vegetables: 'Vegetais', grains: 'Cereais, tubérculos e pães', legumes: 'Leguminosas', dairy: 'Laticínios',
    eggs: 'Ovos', nuts: 'Oleaginosas', seeds: 'Sementes', beverages: 'Bebidas', oils_fats: 'Óleos e gorduras', other: 'Outros',
  }
  for (const r of rows) {
    const foodRow = foodMap.get(Number(r.food_id))
    const category = foodRow?.category || 'other'
    const totalG = Number(r.total_g)
    let purchaseQty = `${(totalG / 1000).toFixed(2)} kg`
    let purchaseUnit = 'kg'
    let approxUnits: number | null = null
    if (foodRow?.unit_weight_g && category !== 'oils_fats' && foodRow.unit_weight_g >= 30 && totalG / foodRow.unit_weight_g >= 1) {
      approxUnits = Math.ceil(totalG / foodRow.unit_weight_g)
      purchaseUnit = 'unidade'
    } else if (totalG < 1000) {
      purchaseQty = `${Math.ceil(totalG)} g`
      purchaseUnit = 'g'
    }
    const itemKey = `food_${r.food_id}`
    const entry = {
      itemKey,
      foodId: r.food_id,
      name: r.food_name,
      totalGrams: Math.round(totalG),
      purchaseLabel: totalG >= 1000 ? `${(totalG / 1000).toFixed(2).replace('.', ',')} kg` : `${Math.round(totalG)} g`,
      purchaseUnit,
      approxUnits: approxUnits ? `${approxUnits} unid.` : null,
      category,
      categoryLabel: catLabels[category] || category,
      checked: checkMap.get(itemKey) ?? false,
    }
    const catName = entry.categoryLabel
    groups[catName] = groups[catName] || []
    groups[catName].push(entry)
  }

  return Object.entries(groups)
    .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
    .map(([categoryLabel, items]) => ({ categoryLabel, items }))
}

export async function executeGeneratePlan(userId: number, athleteInput: AthleteInput, nutrition: ReturnType<typeof import('../nutrition/engine').calculateNutrition>, scope: 'daily' | 'weekly', name?: string, startDate?: string, seed?: number) {
  const catalog = await getAllVisibleFoods(userId)
  const generated: GeneratedPlanResult = generateMealPlan({
    scope,
    nutrition,
    athlete: {
      age: athleteInput.age,
      mealsPerDay: athleteInput.mealsPerDay,
      desiredMeals: athleteInput.desiredMeals,
      allergies: athleteInput.allergies,
      intolerances: athleteInput.intolerances,
      preferences: athleteInput.preferences,
      religiousRestrictions: athleteInput.religiousRestrictions,
      dislikedFoods: athleteInput.dislikedFoods,
      budgetLevel: athleteInput.budgetLevel,
    },
    catalog,
    startDate: startDate || todayStr(),
    seed,
  })

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { OBJECTIVES } = require('../nutrition/types') as typeof import('../nutrition/types')
  const objLabel = OBJECTIVES.find((o) => o.value === athleteInput.objective)?.label || athleteInput.objective
  const planName = name?.trim() || (scope === 'weekly' ? 'Planejamento Semanal' : 'Dieta Diária') + ` · ${objLabel}`

  const planId = await withTransaction(async (tx) => {
    await tx.run(`UPDATE meal_plans SET is_active = 0 WHERE owner_id = ? AND is_active = 1`, params([userId]))
    const p = await tx.run(
      `INSERT INTO meal_plans (owner_id, name, scope, start_date, objective, target_calories, target_protein_g, target_carbs_g, target_fat_g, meals_config_json, days_summary_json, generation_meta_json, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      params([
        userId,
        planName.slice(0, 120),
        scope,
        startDate || todayStr(),
        athleteInput.objective,
        nutrition.macroCalories,
        nutrition.macros.protein.grams,
        nutrition.macros.carbs.grams,
        nutrition.macros.fat.grams,
        JSON.stringify(nutrition.mealDistribution),
        JSON.stringify(generated.daysSummary),
        JSON.stringify({ notes: generated.notes, engine: 'deterministic-v1', seed: seed ?? null }),
      ]),
    )
    const id = Number(p.lastInsertRowid)
    // Inserção em lote (8 linhas por comando): reduz drasticamente os round-trips em banco remoto (Turso)
    const CHUNK = 8
    for (let i = 0; i < generated.items.length; i += CHUNK) {
      const chunk = generated.items.slice(i, i + CHUNK)
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')
      const args: unknown[] = []
      chunk.forEach((it, j) => {
        args.push(id, it.dayOfWeek, it.mealType, it.mealLabel, it.foodId, it.foodName, it.prepState, it.quantityG, it.calories, it.proteinG, it.carbsG, it.fatG, it.fiberG, i + j, JSON.stringify(it.alternatives))
      })
      await tx.run(
        `INSERT INTO meal_plan_items (plan_id, day_of_week, meal_type, meal_label, food_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, fiber_g, sort_order, alternatives_json) VALUES ${placeholders}`,
        params(args),
      )
    }
    return id
  })

  void runSql
  const full = await loadPlanFull(planId, userId)
  return { planId, ...full!, generationNotes: generated.notes }
}

export async function computeSubstitutionsForItem(userId: number, planId: number, itemId: number) {
  const plan = (await queryOne(`SELECT * FROM meal_plans WHERE id = ? AND owner_id = ?`, planId, userId)) as any
  if (!plan) return null
  const item = (await queryOne(`SELECT * FROM meal_plan_items WHERE id = ? AND plan_id = ?`, itemId, planId)) as any
  if (!item) return null
  const target = item.food_id ? await findFoodById(item.food_id, userId) : null
  if (!target) return { item, alternatives: [], message: 'Item sem alimento-base na base de dados.' }

  const [profile, catalog] = await Promise.all([getProfile(userId), getAllVisibleFoods(userId)])
  const p = profile as any
  const restrictions = {
    allergies: p ? parseJson<string[]>(p.allergies_json, []) : [],
    intolerances: p ? parseJson<string[]>(p.intolerances_json, []) : [],
    preferences: p ? parseJson<string[]>(p.preferences_json, []) : [],
    religiousRestrictions: p ? parseJson<string[]>(p.religious_restrictions_json, []) : [],
    dislikedFoods: p ? parseJson<string[]>(p.disliked_foods_json, []) : [],
    budgetLevel: p?.budget_level || 'medium',
  }

  const alternatives = findSubstitutions(target, Number(item.quantity_g), catalog, restrictions, 6)
  return { item, target, alternatives, restrictions }
}

export function buildItemNutrientsForFood(food: NonNullable<Awaited<ReturnType<typeof findFoodById>>>, grams: number) {
  const n = scaleNutrients(food, grams)
  return {
    calories: n.calories,
    protein_g: n.protein,
    carbs_g: n.carbs,
    fat_g: n.fat,
    fiber_g: n.fiber ?? 0,
  }
}

export type { MealType }
