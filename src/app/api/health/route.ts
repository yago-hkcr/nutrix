import { jsonOk } from '@/lib/server/http'
import { queryOne } from '@/lib/db/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    await queryOne(`SELECT 1 as ok`)
    return jsonOk({ status: 'ok', service: 'NUTRIX', database: 'connected', timestamp: new Date().toISOString() })
  } catch {
    return Response.json({ status: 'degraded', database: 'error' }, { status: 503 })
  }
}
