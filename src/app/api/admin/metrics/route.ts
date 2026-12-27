import { guardApi } from '@/lib/server/guard'
import { jsonOk } from '@/lib/server/http'
import { queryAll, queryOne } from '@/lib/db/client'
import fs from 'node:fs'
import path from 'node:path'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req, { admin: true })
  if (auth.response) return auth.response

  const totalUsers = (await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM users`))?.c ?? 0
  const adminUsers = (await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM users WHERE role='admin'`))?.c ?? 0
  const activeLast7 = (await queryOne<{ c: number }>(`SELECT COUNT(DISTINCT owner_id) as c FROM food_diary WHERE created_at >= datetime('now', '-7 days')`))?.c ?? 0
  const totalFoods = (await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM food_items`))?.c ?? 0
  const customFoods = (await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM food_items WHERE owner_id IS NOT NULL`))?.c ?? 0
  const totalMeals = (await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM food_diary`))?.c ?? 0
  const totalPlans = (await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM meal_plans`))?.c ?? 0

  const foodsBySource = await queryAll(`SELECT s.code as source, s.name as name, COUNT(f.id) as count FROM food_sources s LEFT JOIN food_items f ON f.source_id = s.id GROUP BY s.id ORDER BY count DESC`)

  const aiTotals = await queryOne(
    `SELECT COUNT(*) as calls, COALESCE(SUM(total_tokens), 0) as tokens, COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) as errors, COALESCE(SUM(CASE WHEN feature='scanner_vision' AND status='ok' THEN 1 ELSE 0 END), 0) as scans FROM ai_usage_logs`,
  ) as any
  const aiToday = await queryOne(
    `SELECT COUNT(*) as calls, COALESCE(SUM(total_tokens), 0) as tokens FROM ai_usage_logs WHERE date(created_at) = date('now')`,
  ) as any
  const aiByProviderModel = await queryAll(
    `SELECT provider, model, COUNT(*) as calls, SUM(total_tokens) as tokens, SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) as errors FROM ai_usage_logs GROUP BY provider, model ORDER BY calls DESC`,
  )

  const apiHealth = await queryAll(
    `SELECT source,
            COUNT(*) as total_calls,
            SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) as ok_calls,
            SUM(CASE WHEN status IN ('error','rate_limited') THEN 1 ELSE 0 END) as errors,
            SUM(CASE WHEN status = 'rate_limited' THEN 1 ELSE 0 END) as rate_limits,
            MAX(created_at) as last_attempt_at,
            MAX(CASE WHEN status='ok' THEN created_at ELSE NULL END) as last_success_at
     FROM sync_logs GROUP BY source ORDER BY total_calls DESC`,
  )

  const recentSync = await queryAll(`SELECT * FROM sync_logs ORDER BY id DESC LIMIT 25`)
  const recentErrors = await queryAll(
    `SELECT * FROM (
       SELECT id, created_at, 'API: ' || source as origin, status, COALESCE(error_message, query) as message FROM sync_logs WHERE status IN ('error', 'rate_limited')
       UNION ALL
       SELECT id, created_at, 'IA: ' || feature as origin, 'error' as status, COALESCE(error_code, 'erro') as message FROM ai_usage_logs WHERE status = 'error'
     ) ORDER BY created_at DESC LIMIT 15`,
  )

  const pendingCorrections = (await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM food_corrections WHERE status = 'pending'`))?.c ?? 0
  const duplicateNames = await queryAll(
    `SELECT LOWER(TRIM(name)) as normalized_name, COUNT(*) as count, GROUP_CONCAT(id) as ids
     FROM food_items GROUP BY LOWER(TRIM(name)) HAVING COUNT(*) > 1 ORDER BY count DESC LIMIT 20`,
  )

  let dbSizeBytes = 0
  try {
    const p = process.env.NUTRIX_DATA_DIR || path.join(process.cwd(), 'data')
    dbSizeBytes = fs.statSync(path.join(p, 'nutrix.db')).size
  } catch {}

  return jsonOk({
    kpis: {
      totalUsers,
      adminUsers,
      activeLast7,
      totalFoods,
      customFoods,
      totalMeals,
      totalPlans,
      pendingCorrections,
      aiCallsTotal: aiTotals?.calls || 0,
      aiTokensTotal: aiTotals?.tokens || 0,
      aiErrorsTotal: aiTotals?.errors || 0,
      aiScansOk: aiTotals?.scans || 0,
      aiCallsToday: aiToday?.calls || 0,
      aiTokensToday: aiToday?.tokens || 0,
      externalAiCostUsd: 0,
      dbSizeBytes,
    },
    foodsBySource,
    aiByProviderModel,
    apiHealth,
    recentSync,
    recentErrors,
    duplicateNames,
  })
}
