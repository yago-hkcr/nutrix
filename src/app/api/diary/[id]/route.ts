import { guardApi } from '@/lib/server/guard'
import { handleRouteError, isValidDateStr, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryOne, runSql, withTransaction } from '@/lib/db/client'
import { buildDiaryItemValues, loadDiaryByDate } from '@/lib/server/diary-service'
import { MEAL_TYPES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = guardApi(req)
    if (auth.response) return auth.response
    const { id: rawId } = await ctx.params
    const id = Number(rawId)
    const existing = queryOne(`SELECT * FROM food_diary WHERE id = ? AND owner_id = ?`, id, auth.user.id) as any
    if (!existing) return jsonError('Refeição não encontrada ou não pertence a você.', 404)

    const body = await readJsonBody(req, 256 * 1024)
    const entryDate = body.entryDate && isValidDateStr(String(body.entryDate)) ? String(body.entryDate) : existing.entry_date
    const mealType = body.mealType && MEAL_TYPES.some((m) => m.value === body.mealType) ? String(body.mealType) : existing.meal_type
    const mealLabel = body.mealLabel
      ? String(body.mealLabel).slice(0, 100)
      : body.mealType
        ? MEAL_TYPES.find((m) => m.value === mealType)?.label || existing.meal_label
        : existing.meal_label

    const built = Array.isArray(body.items) ? body.items.map((it) => buildDiaryItemValues(it, auth.user.id)) : null

    withTransaction((db) => {
      db.prepare(
        `UPDATE food_diary SET entry_date = ?, meal_type = ?, meal_label = ?, notes = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?`,
      ).run(entryDate, mealType, mealLabel, body.notes !== undefined ? String(body.notes || '').slice(0, 500) : existing.notes, id, auth.user.id)
      if (built) {
        db.prepare(`DELETE FROM food_diary_items WHERE diary_id = ? AND owner_id = ?`).run(id, auth.user.id)
        const ins = db.prepare(
          `INSERT INTO food_diary_items
          (diary_id, owner_id, food_id, recipe_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, saturated_fat_g, fiber_g, sodium_mg, source_label, confidence)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        for (const it of built) {
          ins.run(diaryIdRef(id), auth.user.id, it.foodId, it.recipeId, it.foodName, it.prepState, it.quantityG, it.calories, it.protein, it.carbs, it.fat, it.saturatedFat, it.fiber, it.sodiumMg, it.sourceLabel, it.confidence)
        }
      }
    })
    void runSql
    return jsonOk({ ok: true, day: loadDiaryByDate(auth.user.id, entryDate) })
  } catch (err) {
    return handleRouteError(err)
  }
}

function diaryIdRef(id: number) {
  return id
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const id = Number(rawId)
  const row = queryOne(`SELECT entry_date FROM food_diary WHERE id = ? AND owner_id = ?`, id, auth.user.id) as any
  if (!row) return jsonError('Refeição não encontrada ou sem permissão.', 404)
  const res = runSql(`DELETE FROM food_diary WHERE id = ? AND owner_id = ?`, id, auth.user.id)
  if (res.changes === 0) return jsonError('Nada foi excluído.', 404)
  return jsonOk({ deleted: true, day: loadDiaryByDate(auth.user.id, row.entry_date) })
}
