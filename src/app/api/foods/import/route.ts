import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, rateLimit, readJsonBody } from '@/lib/server/http'
import { searchUsdaFoods } from '@/lib/integrations/usda'
import { searchOffFoods } from '@/lib/integrations/openfoodfacts'
import { logSync } from '@/lib/db/food-repo'

export const runtime = 'nodejs'

/** Importação sincronizada (persistência em banco) de alimentos externos para o catálogo. */
export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const rl = rateLimit(`import:${auth.user.id}`, 15, 5 * 60 * 1000)
    if (!rl.ok) return jsonError('Muitas sincronizações externas em sequência. Aguarde alguns minutos.', 429, 'RATE_LIMITED')

    const body = await readJsonBody(req, 32 * 1024)
    const q = String(body.query || '').trim().slice(0, 120)
    const source = body.source === 'usda' ? 'usda' : body.source === 'off' ? 'off' : null
    if (q.length < 2) return jsonError('Informe uma consulta (mínimo 2 caracteres) para importar.', 400)
    if (!source) return jsonError('Informe a fonte de importação: usda ou off.', 400)

    if (source === 'usda') {
      const r = await searchUsdaFoods(q, { pageSize: 20, forceRefresh: Boolean(body.forceRefresh), dataTypes: body.branded ? ['Branded'] : undefined })
      return jsonOk({ source: 'USDA', importedCount: r.items.length, items: r.items, translatedQuery: r.translatedQuery, fromCache: r.fromCache })
    } else {
      const r = await searchOffFoods(q, { pageSize: 25, page: Number(body.page || 1) })
      return jsonOk({ source: 'OFF', importedCount: r.items.length, items: r.items, fromCache: r.fromCache })
    }
  } catch (err: any) {
    await logSync({ source: 'EXTERNAL', operation: 'import', status: 'error', errorMessage: String(err?.message || err).slice(0, 200) })
    return jsonError(err?.message || 'Falha ao importar da fonte externa.', err?.status || 502, err?.code || 'IMPORT_ERROR')
  }
}

void handleRouteError
