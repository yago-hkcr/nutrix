import { guardApi } from '@/lib/server/guard'
import { jsonError, jsonOk } from '@/lib/server/http'
import { computeSubstitutionsForItem } from '@/lib/server/planner-service'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const body = await req.json().catch(() => ({}))
  const planId = Number(body.planId)
  const itemId = Number(body.itemId)
  if (!planId || !itemId) return jsonError('planId e itemId são obrigatórios.', 400)
  const result = await computeSubstitutionsForItem(auth.user.id, planId, itemId)
  if (!result) return jsonError('Plano ou item não encontrado / sem permissão.', 404)
  return jsonOk(result)
}
