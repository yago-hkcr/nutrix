import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, rateLimit, readJsonBody } from '@/lib/server/http'
import { normalizeSyncChanges, normalizeSyncDeviceId, pullSyncChanges, pushSyncChanges } from '@/lib/server/sync-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const rl = rateLimit(`sync:pull:${auth.user.id}`, 300, 60_000)
    if (!rl.ok) return jsonError('Muitas sincronizações em pouco tempo. Tente novamente em instantes.', 429, 'RATE_LIMITED')
    const url = new URL(req.url)
    const result = await pullSyncChanges(auth.user.id, url.searchParams.get('since') ?? 0, url.searchParams.get('limit') ?? 200)
    return jsonOk(result)
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const rl = rateLimit(`sync:push:${auth.user.id}`, 120, 60_000)
    if (!rl.ok) return jsonError('Muitas alterações enviadas em pouco tempo. Tente novamente em instantes.', 429, 'RATE_LIMITED')
    const body = await readJsonBody(req, 2_000_000)
    const deviceId = normalizeSyncDeviceId(body.deviceId)
    const changes = normalizeSyncChanges(body.changes)
    const result = await pushSyncChanges(auth.user.id, deviceId, changes)
    return jsonOk(result)
  } catch (err) {
    return handleRouteError(err)
  }
}
