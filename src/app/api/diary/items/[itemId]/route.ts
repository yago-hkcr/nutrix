import { guardApi } from '@/lib/server/guard'
import { jsonError, jsonOk } from '@/lib/server/http'
import { queryOne, runSql, withTransaction, params } from '@/lib/db/client'
import { findFoodById } from '@/lib/db/food-repo'
import { scaleNutrients } from '@/lib/nutrition/engine'

export const runtime = 'nodejs'

export async function PUT(req: Request, ctx: { params: Promise<{ itemId: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { itemId: rawId } = await ctx.params
  const itemId = Number(rawId)
  const item = await queryOne(`SELECT * FROM food_diary_items WHERE id = ? AND owner_id = ?`, itemId, auth.user.id) as any
  if (!item) return jsonError('Item não encontrado ou sem permissão.', 404)

  const body = await req.json().catch(() => ({}))
  const grams = body.quantityG !== undefined ? Number(body.quantityG) : Number(item.quantity_g)
  if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) {
    return jsonError('Quantidade em gramas inválida (0,1 a 5.000 g).', 400)
  }

  let foodId = item.food_id
  let foodName = item.food_name
  let prepState = item.prep_state
  let sourceLabel = item.source_label

  if (body.foodId && Number(body.foodId) !== item.food_id) {
    const newFood = await findFoodById(Number(body.foodId), auth.user.id)
    if (!newFood) return jsonError('Novo alimento não encontrado.', 404)
    foodId = newFood.id
    foodName = newFood.name
    prepState = newFood.prep_state
    sourceLabel = newFood.source_name || newFood.source_code
  }

  let calories = Number(item.calories)
  let protein = Number(item.protein_g || 0)
  let carbs = Number(item.carbs_g || 0)
  let fat = Number(item.fat_g || 0)
  let fiber = item.fiber_g !== null ? Number(item.fiber_g) : null

  if (foodId) {
    const f = await findFoodById(foodId, auth.user.id)
    if (f) {
      const n = scaleNutrients(f, grams)
      calories = n.calories
      protein = n.protein
      carbs = n.carbs
      fat = n.fat
      fiber = n.fiber
    }
  } else {
    // Snapshot (item sem food_id) — escala proporcional
    const factor = grams / Number(item.quantity_g)
    calories = Math.round(Number(item.calories) * factor * 10) / 10
    protein = Math.round(Number(item.protein_g || 0) * factor * 10) / 10
    carbs = Math.round(Number(item.carbs_g || 0) * factor * 10) / 10
    fat = Math.round(Number(item.fat_g || 0) * factor * 10) / 10
    fiber = item.fiber_g !== null ? Math.round(Number(item.fiber_g) * factor * 10) / 10 : null
  }

  await withTransaction(async (tx) => {
    await tx.run(
      `UPDATE food_diary_items SET food_id = ?, food_name = ?, prep_state = ?, quantity_g = ?, calories = ?, protein_g = ?, carbs_g = ?, fat_g = ?, fiber_g = ?, source_label = ?
       WHERE id = ? AND owner_id = ?`,
      params([foodId, foodName, prepState, grams, calories, protein, carbs, fat, fiber, sourceLabel, itemId, auth.user.id]),
    )
    await tx.run(`UPDATE food_diary SET updated_at = datetime('now') WHERE id = ? AND owner_id = ?`, params([item.diary_id, auth.user.id]))
  })
  void runSql
  return jsonOk({ ok: true, item: await queryOne(`SELECT * FROM food_diary_items WHERE id = ?`, itemId) })
}

export async function DELETE(req: Request, ctx: { params: Promise<{ itemId: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { itemId: rawId } = await ctx.params
  const itemId = Number(rawId)
  const item = await queryOne(`SELECT diary_id FROM food_diary_items WHERE id = ? AND owner_id = ?`, itemId, auth.user.id) as any
  if (!item) return jsonError('Item não encontrado ou sem permissão.', 404)
  const res = await runSql(`DELETE FROM food_diary_items WHERE id = ? AND owner_id = ?`, itemId, auth.user.id)
  if (res.changes === 0) return jsonError('Nada foi removido.', 404)
  // Remove refeição-pai se ficou vazia e sem anotações
  const remaining = await queryOne(`SELECT COUNT(*) as c FROM food_diary_items WHERE diary_id = ?`, item.diary_id) as any
  if (remaining?.c === 0) {
    await runSql(`DELETE FROM food_diary WHERE id = ? AND owner_id = ? AND (notes IS NULL OR notes = '')`, item.diary_id, auth.user.id)
  }
  return jsonOk({ deleted: true })
}
