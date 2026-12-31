import { queryAll, queryOne, runSql, mapFoodRow, withTransaction, parseJson, jsonStr, params, type DbExecutor } from './client'
import { normalizeText } from '../nutrition/food-search'
import type { FoodItem } from '../nutrition/types'

export interface ExternalFoodPayload {
  sourceCode: 'USDA' | 'OFF' | 'TACO' | 'TBCA' | 'CUSTOM'
  externalId: string | null
  name: string
  internationalName?: string | null
  category: string
  brand?: string | null
  barcode?: string | null
  calories_100g: number | null
  protein_100g: number | null
  carbs_100g: number | null
  fat_100g: number | null
  saturated_fat_100g?: number | null
  fiber_100g?: number | null
  sugars_100g?: number | null
  sodium_mg_100g?: number | null
  vitamins?: Record<string, number> | null
  minerals?: Record<string, number> | null
  serving_size_g?: number | null
  serving_label?: string | null
  unit_weight_g?: number | null
  prep_state: string
  country?: string | null
  budget_tier?: 'low' | 'medium' | 'high' | null
  image_url?: string | null
  allergens?: string[]
  tags?: string[]
  reference_label?: string | null
  ownerId?: number | null
  verified?: number
  portions?: { label: string; weight_g: number }[]
  extraNutrients?: { code: string; name: string; amount: number; unit: string }[]
}

export async function getSourceId(code: string): Promise<number> {
  const r = await queryOne<{ id: number }>(`SELECT id FROM food_sources WHERE code = ?`, code)
  if (!r) throw new Error(`Fonte de dados não cadastrada: ${code}`)
  return r.id
}

/**
 * Versão do upsert que participa de uma transação já aberta. Permite criar o alimento
 * personalizado e a receita na MESMA transação (tudo é confirmado ou revertido junto).
 */
export async function upsertFoodRecordTx(tx: DbExecutor, payload: ExternalFoodPayload): Promise<{ id: number; created: boolean; mergedDuplicate: boolean }> {
    const srcRow = await tx.get<{ id: number }>(`SELECT id FROM food_sources WHERE code = ?`, params([payload.sourceCode]))
    if (!srcRow) throw new Error(`Fonte de dados não cadastrada: ${payload.sourceCode}`)
    const sourceId = Number(srcRow.id)
    const barcodeClean = payload.barcode ? String(payload.barcode).replace(/\D/g, '') : null

    // 1. Duplicidade por código de barras em food_barcodes
    if (barcodeClean && barcodeClean.length >= 6 && payload.sourceCode !== 'CUSTOM') {
      const byBarcode = await tx.get<{ food_id: number }>(`SELECT food_id FROM food_barcodes WHERE barcode = ?`, params([barcodeClean]))
      if (byBarcode) {
        return { id: Number(byBarcode.food_id), created: false, mergedDuplicate: true }
      }
    }

    const rowData: Record<string, unknown> = {
      source_id: sourceId,
      external_id: payload.externalId ? String(payload.externalId) : null,
      name: payload.name,
      international_name: payload.internationalName ?? null,
      category: payload.category,
      brand: payload.brand ?? null,
      barcode: barcodeClean || null,
      calories_100g: payload.calories_100g,
      protein_100g: payload.protein_100g,
      carbs_100g: payload.carbs_100g,
      fat_100g: payload.fat_100g,
      saturated_fat_100g: payload.saturated_fat_100g ?? null,
      fiber_100g: payload.fiber_100g ?? null,
      sugars_100g: payload.sugars_100g ?? null,
      sodium_mg_100g: payload.sodium_mg_100g ?? null,
      vitamins_json: payload.vitamins ? jsonStr(payload.vitamins) : null,
      minerals_json: payload.minerals ? jsonStr(payload.minerals) : null,
      serving_size_g: payload.serving_size_g ?? 100,
      serving_label: payload.serving_label ?? '100 g',
      unit_weight_g: payload.unit_weight_g ?? null,
      prep_state: payload.prep_state || 'unknown',
      country: payload.country ?? 'BR',
      budget_tier: payload.budget_tier ?? 'medium',
      image_url: payload.image_url ?? null,
      allergens_json: jsonStr(payload.allergens ?? []),
      tags_json: jsonStr(payload.tags ?? []),
      reference_label: payload.reference_label ?? payload.sourceCode,
      search_text: normalizeText(`${payload.name} ${payload.internationalName || ''} ${payload.brand || ''} ${payload.category} ${(payload.tags ?? []).join(' ')}`),
      verified: payload.verified ?? 1,
      owner_id: payload.ownerId ?? null,
    }

    let foodId: number | null = null
    let created = false

    if (payload.externalId) {
      const existing = await tx.get<{ id: number }>(
        `SELECT id FROM food_items WHERE source_id = ? AND external_id = ? AND owner_id IS ?`,
        params([sourceId, String(payload.externalId), payload.ownerId ?? null]),
      )
      if (existing) foodId = Number(existing.id)
    }

    if (foodId !== null) {
      // Não sobrescreve owner_id nem barcode já existente com NULL
      const updateCols = Object.keys(rowData).filter((k) => k !== 'owner_id' && k !== 'barcode')
      const assignments = [...updateCols.map((k) => `${k} = ?`), 'barcode = COALESCE(?, barcode)', `updated_at = datetime('now')`]
      const updateVals = [...updateCols.map((k) => rowData[k]), rowData.barcode, foodId]
      await tx.run(`UPDATE food_items SET ${assignments.join(', ')} WHERE id = ?`, params(updateVals))
    } else {
      const cols = Object.keys(rowData)
      const placeholders = cols.map(() => '?').join(', ')
      const values = cols.map((k) => rowData[k])
      const res = await tx.run(`INSERT INTO food_items (${cols.join(', ')}) VALUES (${placeholders})`, params(values))
      foodId = Number(res.lastInsertRowid)
      created = true
    }

    if (barcodeClean && barcodeClean.length >= 6) {
      await tx.run(
        `INSERT OR IGNORE INTO food_barcodes (food_id, barcode, source_id, country) VALUES (?, ?, ?, ?)`,
        params([foodId, barcodeClean, sourceId, payload.country ?? null]),
      )
    }

    if (created && payload.portions && payload.portions.length) {
      for (const p of payload.portions.slice(0, 10)) {
        if (p.weight_g > 0 && p.weight_g < 5000) {
          await tx.run(`INSERT INTO food_portions (food_id, label, weight_g, unit) VALUES (?, ?, ?, 'g')`, params([foodId, String(p.label).slice(0, 100), p.weight_g]))
        }
      }
    }

    if (payload.extraNutrients && payload.extraNutrients.length) {
      await tx.run(`DELETE FROM food_nutrients WHERE food_id = ?`, params([foodId]))
      for (const n of payload.extraNutrients.slice(0, 30)) {
        await tx.run(
          `INSERT INTO food_nutrients (food_id, nutrient_code, name, amount, unit, per_amount_g) VALUES (?, ?, ?, ?, ?, 100)`,
          params([foodId, n.code, n.name, n.amount, n.unit]),
        )
      }
    }

    return { id: foodId, created, mergedDuplicate: false }
}

/** Upsert transacional com detecção de duplicidade por fonte+external_id ou código de barras. */
export async function upsertFoodRecord(payload: ExternalFoodPayload): Promise<{ id: number; created: boolean; mergedDuplicate: boolean }> {
  return withTransaction((tx) => upsertFoodRecordTx(tx, payload))
}

export async function findFoodById(id: number, userId: number): Promise<FoodItem | null> {
  const row = await queryOne(
    `SELECT f.*, s.code as source_code, s.name as source_full_name
     FROM food_items f JOIN food_sources s ON s.id = f.source_id
     WHERE f.id = ? AND (f.owner_id IS NULL OR f.owner_id = ?)`,
    id,
    userId,
  )
  return row ? mapFoodRow({ ...row, source_name: (row as any).source_full_name }) : null
}

export async function getPortionsForFood(foodId: number) {
  return queryAll(`SELECT id, label, weight_g, unit FROM food_portions WHERE food_id = ? ORDER BY weight_g ASC`, foodId)
}

export async function getExtraNutrients(foodId: number) {
  return queryAll(`SELECT nutrient_code as code, name, amount, unit FROM food_nutrients WHERE food_id = ? ORDER BY id ASC`, foodId)
}

export async function getAllVisibleFoods(userId: number): Promise<FoodItem[]> {
  const rows = await queryAll(
    `SELECT f.*, s.code as source_code, s.name as source_full_name
     FROM food_items f JOIN food_sources s ON s.id = f.source_id
     WHERE f.owner_id IS NULL OR f.owner_id = ?
     ORDER BY f.name ASC`,
    userId,
  )
  return rows.map((r: any) => mapFoodRow({ ...r, source_name: r.source_full_name }))
}

export async function findFoodByBarcode(code: string, userId?: number): Promise<FoodItem | null> {
  const clean = code.replace(/\D/g, '')
  const ownerClause = userId !== undefined ? '(f.owner_id IS NULL OR f.owner_id = ?)' : '(f.owner_id IS NULL)'
  const args = userId !== undefined ? [clean, clean, userId] : [clean, clean]
  const r = await queryOne(
    `SELECT f.*, s.code as source_code, s.name as source_full_name
     FROM food_items f
     JOIN food_sources s ON s.id = f.source_id
     WHERE (f.barcode = ? OR EXISTS (SELECT 1 FROM food_barcodes b WHERE b.food_id = f.id AND b.barcode = ?))
       AND ${ownerClause}
     ORDER BY CASE WHEN f.owner_id IS NULL THEN 0 ELSE 1 END, f.verified DESC
     LIMIT 1`,
    ...args,
  )
  return r ? mapFoodRow({ ...r, source_name: (r as any).source_full_name }) : null
}

export async function logSync(paramsIn: {
  source: string
  operation: string
  query?: string | null
  status: string
  itemsSynced?: number
  errorMessage?: string | null
  durationMs?: number
  triggeredBy?: string
}) {
  await runSql(
    `INSERT INTO sync_logs (source, operation, query, status, items_synced, error_message, duration_ms, triggered_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    paramsIn.source,
    paramsIn.operation,
    (paramsIn.query || '').slice(0, 200) || null,
    paramsIn.status,
    paramsIn.itemsSynced ?? 0,
    paramsIn.errorMessage ? String(paramsIn.errorMessage).slice(0, 300) : null,
    paramsIn.durationMs ?? null,
    paramsIn.triggeredBy || 'user',
  )
}

export async function getCached<T>(key: string): Promise<T | null> {
  const row = await queryOne<{ payload_json: string }>(`SELECT payload_json FROM api_cache WHERE cache_key = ? AND expires_at > ?`, key, new Date().toISOString())
  if (!row) return null
  return parseJson<T | null>(row.payload_json, null)
}

export async function setCache(key: string, value: unknown, ttlSeconds: number) {
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString()
  await runSql(
    `INSERT INTO api_cache (cache_key, payload_json, expires_at, created_at) VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(cache_key) DO UPDATE SET payload_json=excluded.payload_json, expires_at=excluded.expires_at, created_at=excluded.created_at`,
    key,
    JSON.stringify(value),
    expiresAt,
  )
}
