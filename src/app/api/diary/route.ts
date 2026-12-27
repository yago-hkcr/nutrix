import { guardApi } from '@/lib/server/guard'
import { handleRouteError, isValidDateStr, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryAll, withTransaction, todayStr, params } from '@/lib/db/client'
import { buildDiaryItemValues, loadDiaryByDate } from '@/lib/server/diary-service'
import { MEAL_TYPES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const url = new URL(req.url)
  const start = url.searchParams.get('start')
  const end = url.searchParams.get('end')
  if (start && end) {
    if (!isValidDateStr(start) || !isValidDateStr(end)) return jsonError('Datas inválidas (YYYY-MM-DD).', 400)
    const dates: string[] = []
    const cur = new Date(`${start}T12:00:00Z`)
    const endD = new Date(`${end}T12:00:00Z`)
    while (cur <= endD && dates.length < 45) {
      dates.push(cur.toISOString().slice(0, 10))
      cur.setUTCDate(cur.getUTCDate() + 1)
    }
    return jsonOk({ days: await Promise.all(dates.map((d) => loadDiaryByDate(auth.user.id, d))) })
  }
  const date = url.searchParams.get('date') || todayStr()
  if (!isValidDateStr(date)) return jsonError('Data inválida (formato esperado: YYYY-MM-DD).', 400)
  return jsonOk(await loadDiaryByDate(auth.user.id, date))
}

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 256 * 1024)
    const entryDate = isValidDateStr(String(body.entryDate || '')) ? String(body.entryDate) : todayStr()
    const mealType = MEAL_TYPES.some((m) => m.value === body.mealType) ? String(body.mealType) : 'lunch'
    const defaultLabel = MEAL_TYPES.find((m) => m.value === mealType)?.label || 'Refeição'
    const mealLabel = body.mealLabel ? String(body.mealLabel).slice(0, 100) : defaultLabel
    const rawItems = Array.isArray(body.items) ? body.items : []
    if (rawItems.length === 0) return jsonError('Adicione pelo menos um alimento ou componente à refeição.', 400)
    if (rawItems.length > 40) return jsonError('Máximo de 40 itens por refeição.', 400)

    let photoId: number | null = null
    if (body.photoId) {
      const ph = (await queryAll(`SELECT id FROM meal_photos WHERE id = ? AND owner_id = ?`, Number(body.photoId), auth.user.id))[0] as any
      if (!ph) return jsonError('Foto inválida ou não pertence ao seu usuário.', 400)
      photoId = ph.id
    }

    // Cálculo server-side por alimento real do banco (não aceita kcal inventada pelo cliente)
    const built = await Promise.all(rawItems.map((it: any) => buildDiaryItemValues(it, auth.user.id)))

    const id = await withTransaction(async (tx) => {
      const m = await tx.run(
        `INSERT INTO food_diary (owner_id, entry_date, meal_type, meal_label, photo_id, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
        params([auth.user.id, entryDate, mealType, mealLabel, photoId, body.notes ? String(body.notes).slice(0, 500) : null]),
      )
      const diaryId = Number(m.lastInsertRowid)
      for (const it of built) {
        await tx.run(
          `INSERT INTO food_diary_items
          (diary_id, owner_id, food_id, recipe_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, saturated_fat_g, fiber_g, sodium_mg, source_label, confidence)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params([
            diaryId,
            auth.user.id,
            it.foodId,
            it.recipeId,
            it.foodName,
            it.prepState,
            it.quantityG,
            it.calories,
            it.protein,
            it.carbs,
            it.fat,
            it.saturatedFat,
            it.fiber,
            it.sodiumMg,
            it.sourceLabel,
            it.confidence,
          ]),
        )
      }
      return diaryId
    })

    return jsonOk({ id, day: await loadDiaryByDate(auth.user.id, entryDate) }, 201)
  } catch (err) {
    return handleRouteError(err)
  }
}
