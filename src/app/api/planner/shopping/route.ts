import { guardApi } from '@/lib/server/guard'
import { jsonError, jsonOk } from '@/lib/server/http'
import { runSql } from '@/lib/db/client'
import { buildShoppingList } from '@/lib/server/planner-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const planId = Number(new URL(req.url).searchParams.get('planId'))
  if (!planId) return jsonError('planId obrigatório.', 400)
  const list = await buildShoppingList(planId, auth.user.id)
  return jsonOk({ groups: list })
}

export async function POST(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const body = await req.json().catch(() => ({}))
  const planId = Number(body.planId)
  const itemKey = String(body.itemKey || '').slice(0, 60)
  if (!planId || !itemKey) return jsonError('Dados inválidos.', 400)
  await runSql(
    `INSERT INTO shopping_checks (owner_id, plan_id, item_key, checked, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(owner_id, plan_id, item_key) DO UPDATE SET checked = excluded.checked, updated_at = datetime('now')`,
    auth.user.id,
    planId,
    itemKey,
    body.checked ? 1 : 0,
  )
  return jsonOk({ ok: true })
}
