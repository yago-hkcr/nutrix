import { guardApi } from '@/lib/server/guard'
import { jsonOk } from '@/lib/server/http'
import { getPublicAiStatus } from '@/lib/integrations/ai'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  return jsonOk(getPublicAiStatus())
}
