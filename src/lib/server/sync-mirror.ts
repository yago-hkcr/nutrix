import { params, type DbExecutor } from '../db/client'

/**
 * Espelha alterações do banco local-first nas tabelas relacionais existentes.
 * Mantém dashboard, IA, plano e clientes antigos consistentes enquanto o cliente
 * usa o banco local como fonte principal. Tudo roda na MESMA transação do push.
 */

type ChangeLike = {
  collection: string
  recordId: string
  data: any
  deleted: boolean
}

function mirrorKind(collection: string): 'diary' | 'water' | null {
  const m = /^u\d+_(diary|water)$/.exec(collection)
  return m ? (m[1] as 'diary' | 'water') : null
}

function asId(raw: unknown, label: string): number {
  const n = Number(raw)
  if (!Number.isSafeInteger(n) || n === 0) throw new Error(`${label} inválido no espelho de sincronização.`)
  return n
}

function optionalNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

async function mirrorDiary(tx: DbExecutor, userId: number, id: number, change: ChangeLike): Promise<void> {
  const existing = await tx.get<{ owner_id: number }>(`SELECT owner_id FROM food_diary WHERE id = ?`, params([id]))
  if (existing && Number(existing.owner_id) !== userId) throw new Error('ID de refeição pertence a outro usuário.')
  if (change.deleted) {
    await tx.run(`DELETE FROM food_diary WHERE id = ? AND owner_id = ?`, params([id, userId]))
    return
  }
  const doc = change.data || {}
  const entryDate = String(doc.entry_date || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) throw new Error('entry_date inválido no espelho do diário.')
  const mealType = String(doc.meal_type || 'lunch').slice(0, 40)
  const mealLabel = String(doc.meal_label || 'Refeição').slice(0, 100)
  let photoId: number | null = optionalNumber(doc.photo_id)
  if (photoId !== null) {
    const photo = await tx.get<{ id: number }>(`SELECT id FROM meal_photos WHERE id = ? AND owner_id = ?`, params([photoId, userId]))
    if (!photo) photoId = null
  }
  const notes = doc.notes ? String(doc.notes).slice(0, 500) : null

  await tx.run(
    `INSERT INTO food_diary (id, owner_id, entry_date, meal_type, meal_label, photo_id, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       entry_date = excluded.entry_date,
       meal_type = excluded.meal_type,
       meal_label = excluded.meal_label,
       photo_id = excluded.photo_id,
       notes = excluded.notes,
       updated_at = datetime('now')
     WHERE food_diary.owner_id = excluded.owner_id`,
    params([id, userId, entryDate, mealType, mealLabel, photoId, notes]),
  )

  await tx.run(`DELETE FROM food_diary_items WHERE diary_id = ? AND owner_id = ?`, params([id, userId]))
  const items = Array.isArray(doc.items) ? doc.items.slice(0, 100) : []
  for (const raw of items) {
    const item = raw || {}
    const itemId = asId(item.id, 'ID de item')
    const existingItem = await tx.get<{ diary_id: number; owner_id: number }>(`SELECT diary_id, owner_id FROM food_diary_items WHERE id = ?`, params([itemId]))
    if (existingItem && (Number(existingItem.owner_id) !== userId || Number(existingItem.diary_id) !== id)) {
      throw new Error('ID de item do diário pertence a outro registro.')
    }
    let foodId = optionalNumber(item.food_id)
    if (foodId !== null) {
      const food = await tx.get<{ id: number }>(`SELECT id FROM food_items WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)`, params([foodId, userId]))
      if (!food) foodId = null
    }
    let recipeId = optionalNumber(item.recipe_id)
    if (recipeId !== null) {
      const recipe = await tx.get<{ id: number }>(`SELECT id FROM recipes WHERE id = ? AND (owner_id = ? OR is_public = 1)`, params([recipeId, userId]))
      if (!recipe) recipeId = null
    }
    const quantityG = Number(item.quantity_g)
    if (!Number.isFinite(quantityG) || quantityG <= 0 || quantityG > 5000) throw new Error('Quantidade inválida no espelho do diário.')
    const calories = Number(item.calories)
    if (!Number.isFinite(calories) || calories < 0 || calories > 100000) throw new Error('Calorias inválidas no espelho do diário.')
    await tx.run(
      `INSERT INTO food_diary_items
        (id, diary_id, owner_id, food_id, recipe_id, food_name, prep_state, quantity_g, calories, protein_g, carbs_g, fat_g, saturated_fat_g, fiber_g, sodium_mg, source_label, confidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         diary_id = excluded.diary_id,
         owner_id = excluded.owner_id,
         food_id = excluded.food_id,
         recipe_id = excluded.recipe_id,
         food_name = excluded.food_name,
         prep_state = excluded.prep_state,
         quantity_g = excluded.quantity_g,
         calories = excluded.calories,
         protein_g = excluded.protein_g,
         carbs_g = excluded.carbs_g,
         fat_g = excluded.fat_g,
         saturated_fat_g = excluded.saturated_fat_g,
         fiber_g = excluded.fiber_g,
         sodium_mg = excluded.sodium_mg,
         source_label = excluded.source_label,
         confidence = excluded.confidence`,
      params([
        itemId,
        id,
        userId,
        foodId,
        recipeId,
        String(item.food_name || 'Alimento').slice(0, 160),
        item.prep_state ? String(item.prep_state).slice(0, 30) : null,
        quantityG,
        calories,
        optionalNumber(item.protein_g) ?? 0,
        optionalNumber(item.carbs_g) ?? 0,
        optionalNumber(item.fat_g) ?? 0,
        optionalNumber(item.saturated_fat_g),
        optionalNumber(item.fiber_g),
        optionalNumber(item.sodium_mg),
        item.source_label ? String(item.source_label).slice(0, 120) : null,
        optionalNumber(item.confidence),
      ]),
    )
  }
}

async function mirrorWater(tx: DbExecutor, userId: number, id: number, change: ChangeLike): Promise<void> {
  const existing = await tx.get<{ owner_id: number }>(`SELECT owner_id FROM hydration_logs WHERE id = ?`, params([id]))
  if (existing && Number(existing.owner_id) !== userId) throw new Error('ID de hidratação pertence a outro usuário.')
  if (change.deleted) {
    await tx.run(`DELETE FROM hydration_logs WHERE id = ? AND owner_id = ?`, params([id, userId]))
    return
  }
  const doc = change.data || {}
  const logDate = String(doc.log_date || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) throw new Error('log_date inválido no espelho de hidratação.')
  const amount = Math.round(Number(doc.amount_ml))
  if (!Number.isFinite(amount) || amount < 1 || amount > 3000) throw new Error('amount_ml inválido no espelho de hidratação.')
  await tx.run(
    `INSERT INTO hydration_logs (id, owner_id, log_date, logged_at, amount_ml, source, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       log_date = excluded.log_date,
       logged_at = excluded.logged_at,
       amount_ml = excluded.amount_ml,
       source = excluded.source,
       notes = excluded.notes
     WHERE hydration_logs.owner_id = excluded.owner_id`,
    params([
      id,
      userId,
      logDate,
      String(doc.logged_at || '12:00').slice(0, 5),
      amount,
      String(doc.source || 'water').slice(0, 30),
      doc.notes ? String(doc.notes).slice(0, 200) : null,
    ]),
  )
}

export async function mirrorSyncChange(tx: DbExecutor, userId: number, change: ChangeLike): Promise<void> {
  const kind = mirrorKind(change.collection)
  if (!kind) return
  const id = asId(change.recordId, 'ID do registro')
  if (kind === 'diary') await mirrorDiary(tx, userId, id, change)
  else await mirrorWater(tx, userId, id, change)
}
