import type { LocalFirstDb } from './engine'
import { scaleNutrients, sumNutrients } from '../nutrition/engine'
import { MEAL_TYPES } from '../nutrition/types'

/**
 * Roteador local-first para diário alimentar e hidratação.
 * As chamadas existentes (`/api/diary*` e `/api/water*`) são atendidas pelo IndexedDB
 * do aparelho, sem depender da rede. As alterações entram na outbox do LocalFirstDb e
 * são sincronizadas depois; o Sync Hub espelha tudo nas tabelas relacionais.
 */

export interface LocalApiResult {
  status: number
  data: any
}

function col(uid: number, name: 'diary' | 'water' | 'goal' | 'food_cache'): string {
  return `u${uid}_${name}`
}

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function shiftDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function nowTimeStr(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function isValidDate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v)
}

let idSeq = 0
function localId(): number {
  idSeq = (idSeq + 1) % 1000
  return -(Date.now() * 1000 + idSeq)
}

function parseBody(options: RequestInit): any {
  const raw = options.body
  if (raw === undefined || raw === null) return {}
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw)
    } catch {
      return {}
    }
  }
  return {}
}

function notifyLocalChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nutrix:local-change'))
}

async function nativeJson(path: string): Promise<any> {
  const res = await fetch(path, { credentials: 'same-origin' })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error || `Falha ao consultar ${path}`)
  return data
}

async function getGoal(db: LocalFirstDb, uid: number): Promise<any> {
  const cached = await db.getData<any>(col(uid, 'goal'), 'current')
  if (cached) return cached
  try {
    const data = await nativeJson('/api/goals')
    if (data?.current) {
      await db.put(col(uid, 'goal'), 'current', data.current, { sync: false })
      return data.current
    }
  } catch {}
  return null
}

async function resolveFoodSnapshot(db: LocalFirstDb, uid: number, raw: any, fallback?: any): Promise<any> {
  if (raw?.foodSnapshot && typeof raw.foodSnapshot === 'object' && raw.foodSnapshot.id) return raw.foodSnapshot
  if (fallback?.food_snapshot && Number(fallback.food_id) === Number(raw?.foodId)) return fallback.food_snapshot
  const foodId = Number(raw?.foodId)
  if (!Number.isFinite(foodId)) throw new Error('Cada item precisa de um alimento real (foodId) ou receita (recipeId).')
  const cached = await db.getData<any>(col(uid, 'food_cache'), String(foodId))
  if (cached) return cached
  const data = await nativeJson(`/api/foods/${foodId}`)
  if (!data?.food) throw new Error('Alimento não encontrado no banco local nem no servidor.')
  await db.put(col(uid, 'food_cache'), String(foodId), data.food, { sync: false })
  return data.food
}

async function buildDiaryItem(db: LocalFirstDb, uid: number, raw: any, diaryId: number, fallback?: any): Promise<any> {
  const quantityG = Number(raw?.quantityG ?? raw?.quantity_g)
  if (!Number.isFinite(quantityG) || quantityG <= 0 || quantityG > 5000) {
    throw new Error('Quantidade em gramas inválida (0,1 a 5.000 g).')
  }
  if (raw?.recipeId) {
    const recipeId = Number(raw.recipeId)
    const cached = await db.getData<any>(col(uid, 'food_cache'), `recipe-${recipeId}`)
    let per100 = cached
    let recipeName = cached?.name
    if (!per100) {
      const data = await nativeJson(`/api/recipes/${recipeId}`)
      per100 = data?.recipe?.per100
      recipeName = data?.recipe?.name
      if (per100) await db.put(col(uid, 'food_cache'), `recipe-${recipeId}`, { ...per100, name: recipeName }, { sync: false })
    }
    if (!per100) throw new Error('Receita não encontrada.')
    const n = scaleNutrients(per100, quantityG)
    return {
      id: localId(),
      diary_id: diaryId,
      owner_id: uid,
      food_id: null,
      recipe_id: recipeId,
      food_name: recipeName || 'Receita',
      prep_state: 'prepared',
      quantity_g: quantityG,
      calories: n.calories,
      protein_g: n.protein,
      carbs_g: n.carbs,
      fat_g: n.fat,
      saturated_fat_g: null,
      fiber_g: n.fiber,
      sodium_mg: null,
      source_label: 'Receita própria calculada',
      confidence: null,
      food_snapshot: null,
    }
  }
  const food = await resolveFoodSnapshot(db, uid, raw, fallback)
  const n = scaleNutrients(food, quantityG)
  return {
    id: localId(),
    diary_id: diaryId,
    owner_id: uid,
    food_id: food.id,
    recipe_id: null,
    food_name: food.name,
    prep_state: food.prep_state || null,
    quantity_g: quantityG,
    calories: n.calories,
    protein_g: n.protein,
    carbs_g: n.carbs,
    fat_g: n.fat,
    saturated_fat_g: n.saturatedFat,
    fiber_g: n.fiber,
    sodium_mg: n.sodiumMg,
    source_label: food.source_name || food.source_code || 'Banco de alimentos',
    confidence: raw?.confidence !== undefined ? Number(raw.confidence) : null,
    food_snapshot: food,
  }
}

async function buildDay(db: LocalFirstDb, uid: number, date: string): Promise<any> {
  const [mealsAll, waterAll, goal] = await Promise.all([
    db.list<any>(col(uid, 'diary')),
    db.list<any>(col(uid, 'water')),
    getGoal(db, uid),
  ])
  const meals = mealsAll
    .filter((r) => r.data?.entry_date === date)
    .map((r) => {
      const m = r.data
      const items = m.items || []
      return {
        ...m,
        items,
        photoUrl: m.photo_id ? `/api/photos/${m.photo_id}` : null,
        totals: sumNutrients(
          items.map((it: any) => ({
            calories: Number(it.calories || 0),
            protein: Number(it.protein_g || 0),
            carbs: Number(it.carbs_g || 0),
            fat: Number(it.fat_g || 0),
            fiber: Number(it.fiber_g || 0),
          })),
        ),
      }
    })
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || Number(a.id) - Number(b.id))
  const totals = sumNutrients(
    meals.flatMap((m) =>
      m.items.map((it: any) => ({
        calories: Number(it.calories || 0),
        protein: Number(it.protein_g || 0),
        carbs: Number(it.carbs_g || 0),
        fat: Number(it.fat_g || 0),
        fiber: Number(it.fiber_g || 0),
      })),
    ),
  )
  const waterLogs = waterAll
    .filter((r) => r.data?.log_date === date)
    .map((r) => r.data)
    .sort((a, b) => String(b.logged_at || '').localeCompare(String(a.logged_at || '')) || Number(b.id) - Number(a.id))
  const waterMl = waterLogs.reduce((s, w) => s + Number(w.amount_ml || 0), 0)
  return { date, meals, totals, waterMl, goal }
}

async function buildSeries(db: LocalFirstDb, uid: number, start: string, end: string): Promise<any> {
  const dates: string[] = []
  let cur = start
  while (cur <= end && dates.length < 45) {
    dates.push(cur)
    cur = shiftDateStr(cur, 1)
  }
  const days = []
  for (const d of dates) days.push(await buildDay(db, uid, d))
  return { days }
}

function err(message: string, status = 400, code = 'BAD_REQUEST'): LocalApiResult {
  return { status, data: { error: message, code } }
}

export function isLocalFirstUrl(url: string): boolean {
  try {
    const pathname = new URL(url, 'http://local.invalid').pathname
    return /^\/api\/(diary|water)(\/|$)/.test(pathname)
  } catch {
    return false
  }
}

/**
 * Tenta atender a requisição no banco local. Retorna null quando não é uma rota
 * local-first ou quando não há usuário ativo (aí o chamador usa a rede normalmente).
 */
export async function handleLocalFirstRequest(url: string, options: RequestInit, db: LocalFirstDb): Promise<LocalApiResult | null> {
  const parsed = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'http://local.invalid')
  const path = parsed.pathname
  if (!/^\/api\/(diary|water)(\/|$)/.test(path)) return null
  const uid = await db.getMeta<number>('activeUserId')
  if (!uid) return null
  const method = String(options.method || 'GET').toUpperCase()
  const diaryCol = col(uid, 'diary')
  const waterCol = col(uid, 'water')

  try {
    // ---------------- /api/diary ----------------
    if (path === '/api/diary') {
      if (method === 'GET') {
        const start = parsed.searchParams.get('start')
        const end = parsed.searchParams.get('end')
        if (start && end) {
          if (!isValidDate(start) || !isValidDate(end)) return err('Datas inválidas (YYYY-MM-DD).')
          return { status: 200, data: await buildSeries(db, uid, start, end) }
        }
        const date = parsed.searchParams.get('date') || localDateStr()
        if (!isValidDate(date)) return err('Data inválida (formato esperado: YYYY-MM-DD).')
        return { status: 200, data: await buildDay(db, uid, date) }
      }
      if (method === 'POST') {
        const body = parseBody(options)
        const entryDate = isValidDate(String(body.entryDate || '')) ? String(body.entryDate) : localDateStr()
        const mealType = MEAL_TYPES.some((m) => m.value === body.mealType) ? String(body.mealType) : 'lunch'
        const defaultLabel = MEAL_TYPES.find((m) => m.value === mealType)?.label || 'Refeição'
        const mealLabel = body.mealLabel ? String(body.mealLabel).slice(0, 100) : defaultLabel
        const rawItems = Array.isArray(body.items) ? body.items : []
        if (rawItems.length === 0) return err('Adicione pelo menos um alimento ou componente à refeição.')
        if (rawItems.length > 40) return err('Máximo de 40 itens por refeição.')
        const id = localId()
        const items = []
        for (const raw of rawItems) items.push(await buildDiaryItem(db, uid, raw, id))
        const now = new Date().toISOString()
        const doc = {
          id,
          entry_date: entryDate,
          meal_type: mealType,
          meal_label: mealLabel,
          photo_id: body.photoId ? Number(body.photoId) : null,
          notes: body.notes ? String(body.notes).slice(0, 500) : null,
          created_at: now,
          updated_at: now,
          items,
        }
        await db.put(diaryCol, String(id), doc)
        notifyLocalChange()
        return { status: 201, data: { id, day: await buildDay(db, uid, entryDate) } }
      }
      return null
    }

    const itemMatch = path.match(/^\/api\/diary\/items\/([^/]+)$/)
    if (itemMatch) {
      const itemId = Number(itemMatch[1])
      if (!Number.isFinite(itemId)) return err('ID de item inválido.')
      const records = await db.list<any>(diaryCol)
      const mealRec = records.find((r) => (r.data.items || []).some((it: any) => Number(it.id) === itemId))
      if (!mealRec) return err('Item não encontrado ou sem permissão.', 404, 'NOT_FOUND')
      const meal = mealRec.data
      const idx = meal.items.findIndex((it: any) => Number(it.id) === itemId)
      if (method === 'PUT') {
        const body = parseBody(options)
        const grams = body.quantityG !== undefined ? Number(body.quantityG) : Number(meal.items[idx].quantity_g)
        if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) return err('Quantidade em gramas inválida (0,1 a 5.000 g).')
        const existing = meal.items[idx]
        let nextItem: any
        if (existing.food_id) {
          const food = existing.food_snapshot || (await resolveFoodSnapshot(db, uid, { foodId: existing.food_id }))
          const n = scaleNutrients(food, grams)
          nextItem = {
            ...existing,
            quantity_g: grams,
            calories: n.calories,
            protein_g: n.protein,
            carbs_g: n.carbs,
            fat_g: n.fat,
            fiber_g: n.fiber,
            saturated_fat_g: n.saturatedFat,
            sodium_mg: n.sodiumMg,
            food_snapshot: food,
          }
        } else {
          const factor = grams / Number(existing.quantity_g || 1)
          nextItem = {
            ...existing,
            quantity_g: grams,
            calories: Math.round(Number(existing.calories || 0) * factor * 10) / 10,
            protein_g: Math.round(Number(existing.protein_g || 0) * factor * 10) / 10,
            carbs_g: Math.round(Number(existing.carbs_g || 0) * factor * 10) / 10,
            fat_g: Math.round(Number(existing.fat_g || 0) * factor * 10) / 10,
            fiber_g: existing.fiber_g !== null && existing.fiber_g !== undefined ? Math.round(Number(existing.fiber_g) * factor * 10) / 10 : null,
          }
        }
        meal.items[idx] = nextItem
        meal.updated_at = new Date().toISOString()
        await db.put(diaryCol, String(meal.id), meal)
        notifyLocalChange()
        return { status: 200, data: { ok: true, item: nextItem } }
      }
      if (method === 'DELETE') {
        meal.items.splice(idx, 1)
        if (meal.items.length === 0 && !meal.notes) await db.delete(diaryCol, String(meal.id))
        else {
          meal.updated_at = new Date().toISOString()
          await db.put(diaryCol, String(meal.id), meal)
        }
        notifyLocalChange()
        return { status: 200, data: { deleted: true } }
      }
      return null
    }

    const mealMatch = path.match(/^\/api\/diary\/([^/]+)$/)
    if (mealMatch) {
      const id = Number(mealMatch[1])
      if (!Number.isFinite(id)) return err('ID inválido.')
      const existing = await db.getData<any>(diaryCol, String(id))
      if (!existing) return err('Refeição não encontrada ou não pertence a você.', 404, 'NOT_FOUND')
      if (method === 'PUT') {
        const body = parseBody(options)
        const entryDate = body.entryDate && isValidDate(String(body.entryDate)) ? String(body.entryDate) : existing.entry_date
        const mealType = body.mealType && MEAL_TYPES.some((m) => m.value === body.mealType) ? String(body.mealType) : existing.meal_type
        const mealLabel = body.mealLabel
          ? String(body.mealLabel).slice(0, 100)
          : body.mealType
            ? MEAL_TYPES.find((m) => m.value === mealType)?.label || existing.meal_label
            : existing.meal_label
        let items = existing.items || []
        if (Array.isArray(body.items)) {
          items = []
          for (let i = 0; i < body.items.length; i++) {
            items.push(await buildDiaryItem(db, uid, body.items[i], id, existing.items?.[i]))
          }
        }
        const doc = {
          ...existing,
          entry_date: entryDate,
          meal_type: mealType,
          meal_label: mealLabel,
          notes: body.notes !== undefined ? String(body.notes || '').slice(0, 500) : existing.notes,
          updated_at: new Date().toISOString(),
          items,
        }
        await db.put(diaryCol, String(id), doc)
        notifyLocalChange()
        return { status: 200, data: { ok: true, day: await buildDay(db, uid, entryDate) } }
      }
      if (method === 'DELETE') {
        await db.delete(diaryCol, String(id))
        notifyLocalChange()
        return { status: 200, data: { deleted: true, day: await buildDay(db, uid, existing.entry_date) } }
      }
      return null
    }

    // ---------------- /api/water ----------------
    if (path === '/api/water') {
      if (method === 'GET') {
        const date = parsed.searchParams.get('date') || localDateStr()
        if (!isValidDate(date)) return err('Data inválida.')
        const day = await buildDay(db, uid, date)
        const logs = (await db.list<any>(waterCol))
          .filter((r) => r.data?.log_date === date)
          .map((r) => r.data)
          .sort((a, b) => String(b.logged_at || '').localeCompare(String(a.logged_at || '')) || Number(b.id) - Number(a.id))
        return { status: 200, data: { date, logs, totalMl: day.waterMl, targetMl: day.goal?.water_ml ?? null } }
      }
      if (method === 'POST') {
        const body = parseBody(options)
        const amountMl = Math.round(Number(body.amountMl))
        if (!Number.isFinite(amountMl) || amountMl < 10 || amountMl > 2000) {
          return err('Quantidade de água inválida (informe entre 10 e 2.000 ml por registro).')
        }
        const logDate = body.logDate && isValidDate(String(body.logDate)) ? String(body.logDate) : localDateStr()
        const loggedAt = body.loggedAt ? String(body.loggedAt).slice(0, 5) : nowTimeStr()
        const id = localId()
        await db.put(waterCol, String(id), {
          id,
          log_date: logDate,
          logged_at: loggedAt,
          amount_ml: amountMl,
          source: String(body.source || 'water').slice(0, 30),
          notes: body.notes ? String(body.notes).slice(0, 200) : null,
          created_at: new Date().toISOString(),
        })
        notifyLocalChange()
        return { status: 201, data: { id } }
      }
      if (method === 'DELETE') {
        const id = Number(parsed.searchParams.get('id'))
        const existing = await db.get(waterCol, String(id))
        if (!existing) return err('Registro não encontrado ou sem permissão.', 404, 'NOT_FOUND')
        await db.delete(waterCol, String(id))
        notifyLocalChange()
        return { status: 200, data: { deleted: true } }
      }
    }

    return null
  } catch (e: any) {
    return err(e?.message || 'Erro ao processar no banco local.', 400, 'LOCAL_API_ERROR')
  }
}
