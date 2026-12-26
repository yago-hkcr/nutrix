import { guardApi } from '@/lib/server/guard'
import { handleRouteError, isValidDateStr, jsonError, jsonOk, readJsonBody, todayStr } from '@/lib/server/http-helpers-bridge'
import { queryOne, runSql, withTransaction } from '@/lib/db/client'
import { buildItemNutrientsForFood, loadPlanFull, mapPlanRow } from '@/lib/server/planner-service'
import { findFoodById, findSubstitutions, getAllVisibleFoods } from '@/lib/server/food-extra-bridge'
import { getProfile } from '@/lib/server/profile-service'
import { parseJson } from '@/lib/db/client'
import { MEAL_TYPES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const data = loadPlanFull(Number(rawId), auth.user.id)
  if (!data) return jsonError('Plano alimentar não encontrado ou sem permissão.', 404)
  return jsonOk(data)
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = guardApi(req)
    if (auth.response) return auth.response
    const { id: rawId } = await ctx.params
    const planId = Number(rawId)
    const owned = queryOne(`SELECT id FROM meal_plans WHERE id = ? AND owner_id = ?`, planId, auth.user.id)
    if (!owned) return jsonError('Plano não encontrado ou sem permissão.', 404)

    const body = await readJsonBody(req, 64 * 1024)
    const action = String(body.action || '')

    if (action === 'rename') {
      const name = String(body.name || '').trim().slice(0, 120)
      if (name.length < 2) return jsonError('Nome do plano muito curto.', 400)
      runSql(`UPDATE meal_plans SET name = ? WHERE id = ? AND owner_id = ?`, name, planId, auth.user.id)
    } else if (action === 'activate') {
      withTransaction((db) => {
        db.prepare(`UPDATE meal_plans SET is_active = 0 WHERE owner_id = ?`).run(auth.user.id)
        db.prepare(`UPDATE meal_plans SET is_active = 1 WHERE id = ? AND owner_id = ?`).run(planId, auth.user.id)
      })
    } else if (action === 'update_item') {
      const itemId = Number(body.itemId)
      const item = queryOne(`SELECT * FROM meal_plan_items WHERE id = ? AND plan_id = ?`, itemId, planId) as any
      if (!item) return jsonError('Item do plano não encontrado.', 404)
      const foodId = body.foodId ? Number(body.foodId) : item.food_id
      const food = findFoodById(foodId, auth.user.id)
      if (!food) return jsonError('Alimento não encontrado na base.', 404)
      const grams = body.quantityG !== undefined ? Number(body.quantityG) : Number(item.quantity_g)
      if (!Number.isFinite(grams) || grams <= 0 || grams > 3000) return jsonError('Quantidade inválida.', 400)
      const n = buildItemNutrientsForFood(food, grams)

      const profile = getProfile(auth.user.id) as any
      const alts = findSubstitutions(food, grams, getAllVisibleFoods(auth.user.id), {
        allergies: profile ? parseJson<string[]>(profile.allergies_json, []) : [],
        dislikedFoods: profile ? parseJson<string[]>(profile.disliked_foods_json, []) : [],
        preferences: profile ? parseJson<string[]>(profile.preferences_json, []) : [],
      }, 3).map((s) => ({ foodId: s.food.id, foodName: s.food.name, grams: s.grams, score: s.similarityPct }))

      runSql(
        `UPDATE meal_plan_items SET food_id = ?, food_name = ?, prep_state = ?, quantity_g = ?, calories = ?, protein_g = ?, carbs_g = ?, fat_g = ?, fiber_g = ?, alternatives_json = ?
         WHERE id = ? AND plan_id = ?`,
        food.id,
        food.name,
        food.prep_state,
        grams,
        n.calories,
        n.protein_g,
        n.carbs_g,
        n.fat_g,
        n.fiber_g,
        JSON.stringify(alts),
        itemId,
        planId,
      )
    } else if (action === 'delete_item') {
      const itemId = Number(body.itemId)
      runSql(`DELETE FROM meal_plan_items WHERE id = ? AND plan_id = ?`, itemId, planId)
    } else if (action === 'add_item') {
      const food = findFoodById(Number(body.foodId), auth.user.id)
      if (!food) return jsonError('Alimento não encontrado.', 404)
      const grams = Number(body.quantityG || 100)
      if (!Number.isFinite(grams) || grams <= 0 || grams > 3000) return jsonError('Quantidade inválida.', 400)
      const mealType = MEAL_TYPES.some((m) => m.value === body.mealType) ? String(body.mealType) : 'lunch'
      const mealLabel = String(body.mealLabel || MEAL_TYPES.find((m) => m.value === mealType)?.label || 'Refeição')
      const n = buildItemNutrientsForFood(food, grams)
      runSql(
        `INSERT INTO meal_plan_items (plan_id, day_of_week, meal_type, meal_label, food_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, fiber_g, sort_order, alternatives_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 999, '[]')`,
        planId,
        Number(body.dayOfWeek || 0),
        mealType,
        mealLabel,
        food.id,
        food.name,
        food.prep_state,
        grams,
        n.calories,
        n.protein_g,
        n.carbs_g,
        n.fat_g,
        n.fiber_g,
      )
    } else {
      return jsonError('Ação não reconhecida.', 400)
    }

    void mapPlanRow
    return jsonOk(loadPlanFull(planId, auth.user.id))
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const planId = Number(rawId)
  const res = runSql(`DELETE FROM meal_plans WHERE id = ? AND owner_id = ?`, planId, auth.user.id)
  if (res.changes === 0) return jsonError('Plano não encontrado ou sem permissão.', 404)
  return jsonOk({ deleted: true })
}

/** Aplica o plano (um dia específico) no diário alimentar real do usuário. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = guardApi(req)
    if (auth.response) return auth.response
    const { id: rawId } = await ctx.params
    const planId = Number(rawId)
    const plan = queryOne(`SELECT * FROM meal_plans WHERE id = ? AND owner_id = ?`, planId, auth.user.id) as any
    if (!plan) return jsonError('Plano não encontrado.', 404)
    const body = await readJsonBody(req, 32 * 1024)
    const date = body.date && isValidDateStr(String(body.date)) ? String(body.date) : todayStr()
    const dayOfWeek = body.dayOfWeek !== undefined ? Number(body.dayOfWeek) : plan.scope === 'weekly' ? ((new Date(`${date}T12:00:00`).getDay() + 6) % 7) + 1 : 0
    const effectiveDay = plan.scope === 'weekly' ? (dayOfWeek >= 1 && dayOfWeek <= 7 ? dayOfWeek : 1) : 0

    const items = withTransaction((db) => {
      const rows = db.prepare(`SELECT * FROM meal_plan_items WHERE plan_id = ? AND day_of_week = ?`).all(planId, effectiveDay) as any[]
      const byMeal = new Map<string, any[]>()
      for (const r of rows) {
        if (!byMeal.has(r.meal_type)) byMeal.set(r.meal_type, [])
        byMeal.get(r.meal_type)!.push(r)
      }
      const diaryIds: number[] = []
      for (const [mealType, list] of byMeal) {
        const label = list[0].meal_label || MEAL_TYPES.find((m) => m.value === mealType)?.label || 'Refeição'
        // Mescla com refeição existente do mesmo tipo no dia, se houver
        const existing = db.prepare(`SELECT id FROM food_diary WHERE owner_id = ? AND entry_date = ? AND meal_type = ? ORDER BY id ASC LIMIT 1`).get(auth.user.id, date, mealType) as any
        let diaryId: number
        if (existing) {
          diaryId = existing.id
          db.prepare(`UPDATE food_diary SET updated_at = datetime('now') WHERE id = ?`).run(diaryId)
        } else {
          const m = db.prepare(`INSERT INTO food_diary (owner_id, entry_date, meal_type, meal_label, notes) VALUES (?, ?, ?, ?, 'Importado do plano alimentar')`).run(auth.user.id, date, mealType, label)
          diaryId = Number(m.lastInsertRowid)
        }
        const ins = db.prepare(
          `INSERT INTO food_diary_items (diary_id, owner_id, food_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, fiber_g, source_label)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Plano alimentar NUTRIX')`,
        )
        for (const it of list) {
          ins.run(diaryId, auth.user.id, it.food_id, it.food_name, it.prep_state, it.quantity_g, it.calories, it.protein_g, it.carbs_g, it.fat_g, it.fiber_g)
        }
        diaryIds.push(diaryId)
      }
      return diaryIds
    })

    return jsonOk({ applied: true, date, mealCount: items.length })
  } catch (err) {
    return handleRouteError(err)
  }
}
