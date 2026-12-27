import { guardApi } from '@/lib/server/guard'
import { handleRouteError, isValidDateStr, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryOne, runSql, withTransaction, params } from '@/lib/db/client'
import { buildDiaryItemValues, loadDiaryByDate } from '@/lib/server/diary-service'
import { MEAL_TYPES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const { id: rawId } = await ctx.params
    const id = Number(rawId)
    const existing = (await queryOne(`SELECT * FROM food_diary WHERE id = ? AND owner_id = ?`, id, auth.user.id)) as any
    if (!existing) return jsonError('Refeição não encontrada ou não pertence a você.', 404)

    const body = await readJsonBody(req, 256 * 1024)
    const entryDate = body.entryDate && isValidDateStr(String(body.entryDate)) ? String(body.entryDate) : existing.entry_date
    const mealType = body.mealType && MEAL_TYPES.some((m) => m.value === body.mealType) ? String(body.mealType) : existing.meal_type
    const mealLabel = body.mealLabel
      ? String(body.mealLabel).slice(0, 100)
      : body.mealType
        ? MEAL_TYPES.find((m) => m.value === mealType)?.label || existing.meal_label
        : existing.meal_label

    const built = Array.isArray(body.items) ? await Promise.all(body.items.map((it: any) => buildDiaryItemValues(it, auth.user.id))) : null

    await withTransaction(async (tx) => {
      await tx.run(
        `UPDATE food_diary SET entry_date = ?, meal_type = ?, meal_label = ?, notes = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?`,
        params([entryDate, mealType, mealLabel, body.notes !== undefined ? String(body.notes || '').slice(0, 500) : existing.notes, id, auth.user.id]),
      )
      if (built) {
        await tx.run(`DELETE FROM food_diary_items WHERE diary_id = ? AND owner_id = ?`, params([id, auth.user.id]))
        for (const it of built) {
          await tx.run(
            `INSERT INTO food_diary_items
            (diary_id, owner_id, food_id, recipe_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, saturated_fat_g, fiber_g, sodium_mg, source_label, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            params([id, auth.user.id, it.foodId, it.recipeId, it.foodName, it.prepState, it.quantityG, it.calories, it.protein, it.carbs, it.fat, it.saturatedFat, it.fiber, it.sodiumMg, it.sourceLabel, it.confidence]),
          )
        }
      }
    })
    void runSql
    return jsonOk({ ok: true, day: await loadDiaryByDate(auth.user.id, entryDate) })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const id = Number(rawId)
  const row = (await queryOne(`SELECT entry_date FROM food_diary WHERE id = ? AND owner_id = ?`, id, auth.user.id)) as any
  if (!row) return jsonError('Refeição não encontrada ou sem permissão.', 404)
  const res = await runSql(`DELETE FROM food_diary WHERE id = ? AND owner_id = ?`, id, auth.user.id)
  if (res.changes === 0) return jsonError('Nada foi excluído.', 404)
  return jsonOk({ deleted: true, day: await loadDiaryByDate(auth.user.id, row.entry_date) })
}
