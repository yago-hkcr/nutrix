import { guardApi } from '@/lib/server/guard'
import { jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryAll, queryOne, runSql, withTransaction } from '@/lib/db/client'
import { logSync } from '@/lib/db/food-repo'
import { importFoodCsv } from '@/lib/integrations/csv-import'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req, { admin: true })
  if (auth.response) return auth.response

  const groups = await queryAll(
    `SELECT LOWER(TRIM(name)) as key, COUNT(*) as c, GROUP_CONCAT(id) as ids
     FROM food_items GROUP BY LOWER(TRIM(name)) HAVING COUNT(*) > 1 LIMIT 40`,
  ) as any[]
  const pairs: any[] = []
  for (const g of groups.slice(0, 20)) {
    const ids = String(g.ids).split(',').map(Number).slice(0, 5)
    const items = await queryAll(
      `SELECT f.id, f.name, f.brand, f.calories_100g, f.protein_100g, f.carbs_100g, f.fat_100g, f.prep_state, f.owner_id, s.code as source_code
       FROM food_items f JOIN food_sources s ON s.id = f.source_id WHERE f.id IN (${ids.map(() => '?').join(',')})`,
      ...ids,
    )
    if (items.length > 1) pairs.push({ key: g.key, items })
  }

  const corrections = (
    await queryAll(
      `SELECT fc.*, f.name as food_name, u.name as reporter_name
       FROM food_corrections fc LEFT JOIN food_items f ON f.id = fc.food_id LEFT JOIN users u ON u.id = fc.reported_by
       ORDER BY CASE WHEN fc.status='pending' THEN 0 ELSE 1 END, fc.id DESC LIMIT 50`,
    )
  ).map((c: any) => ({ ...c, payload: JSON.parse(c.payload_json || '{}') }))

  return jsonOk({ duplicateGroups: pairs, corrections })
}

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req, { admin: true })
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 22_000_000)

    if (body.action === 'import_csv') {
      const source = ['TACO', 'TBCA', 'CUSTOM'].includes(body.sourceCode) ? body.sourceCode : null
      if (!source) return jsonError('Fonte inválida para CSV (use TACO, TBCA ou CUSTOM).', 400)
      const result = await importFoodCsv(String(body.csvText || ''), source, `admin:${auth.user.id}`)
      return jsonOk(result, 201)
    }

    if (body.action === 'merge') {
      const keepId = Number(body.keepId)
      const removeId = Number(body.removeId)
      if (keepId === removeId || !keepId || !removeId) return jsonError('IDs inválidos para mesclagem.', 400)
      const keep = await queryOne(`SELECT id FROM food_items WHERE id = ?`, keepId)
      const remove = await queryOne(`SELECT id FROM food_items WHERE id = ?`, removeId)
      if (!keep || !remove) return jsonError('Um dos alimentos não existe mais.', 404)

      await withTransaction(async (tx) => {
        await tx.run(`UPDATE food_diary_items SET food_id = ? WHERE food_id = ?`, [keepId, removeId])
        await tx.run(`UPDATE meal_plan_items SET food_id = ? WHERE food_id = ?`, [keepId, removeId])
        await tx.run(`UPDATE recipe_ingredients SET food_id = ? WHERE food_id = ?`, [keepId, removeId])
        // Move códigos de barras únicos
        const barcodes = (await tx.all(`SELECT barcode FROM food_barcodes WHERE food_id = ?`, [removeId])) as any[]
        for (const b of barcodes) {
          await tx.run(`INSERT OR IGNORE INTO food_barcodes (food_id, barcode) VALUES (?, ?)`, [keepId, b.barcode])
        }
        await tx.run(`UPDATE food_corrections SET food_id = ? WHERE food_id = ?`, [keepId, removeId])
        await tx.run(`DELETE FROM food_items WHERE id = ?`, [removeId])
      })
      await logSync({ source: 'CUSTOM', operation: 'merge_duplicate', query: `Mesclou #${removeId} em #${keepId}`, status: 'ok', itemsSynced: 1, triggeredBy: `admin:${auth.user.id}` })
      return jsonOk({ merged: true })
    }

    if (body.action === 'resolve_correction') {
      const corrId = Number(body.id)
      const action = body.decision === 'approved' ? 'approved' : 'rejected'
      const corr = await queryOne(`SELECT * FROM food_corrections WHERE id = ?`, corrId) as any
      if (!corr) return jsonError('Correção não encontrada.', 404)
      if (action === 'approved' && corr.issue_type === 'incorrect_nutrition') {
        const payload = JSON.parse(corr.payload_json || '{}')
        if (payload.suggestedCalories && payload.suggestedCalories > 0 && payload.suggestedCalories <= 920) {
          await runSql(`UPDATE food_items SET calories_100g = ?, updated_at = datetime('now') WHERE id = ?`, payload.suggestedCalories, corr.food_id)
        }
      }
      await runSql(`UPDATE food_corrections SET status = ?, resolved_at = datetime('now') WHERE id = ?`, action, corrId)
      return jsonOk({ ok: true })
    }

    if (body.action === 'delete_food') {
      const id = Number(body.id)
      await runSql(`DELETE FROM food_items WHERE id = ?`, id)
      return jsonOk({ deleted: true })
    }

    return jsonError('Ação não reconhecida.', 400)
  } catch (err: any) {
    return jsonError(err?.message || 'Erro na operação administrativa.', 400)
  }
}
