import { guardApi } from '@/lib/server/guard'
import { jsonOk } from '@/lib/server/http'
import { queryAll, queryOne } from '@/lib/db/client'
import { loadPlanFull, mapPlanRow } from '@/lib/server/planner-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const url = new URL(req.url)
  const plans = queryAll(
    `SELECT p.*, (SELECT COUNT(*) FROM meal_plan_items i WHERE i.plan_id = p.id) as item_count
     FROM meal_plans p WHERE p.owner_id = ? ORDER BY p.created_at DESC, p.id DESC`,
    auth.user.id,
  ).map(mapPlanRow)

  const activeRow = queryOne(`SELECT id FROM meal_plans WHERE owner_id = ? AND is_active = 1 ORDER BY id DESC LIMIT 1`, auth.user.id) as any
  const activePlan = activeRow ? loadPlanFull(activeRow.id, auth.user.id) : null
  void url
  return jsonOk({ plans, activePlan })
}
