import { guardApi } from '@/lib/server/guard'
import { jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { searchUsdaFoods } from '@/lib/integrations/usda'
import { getOffProductByBarcode } from '@/lib/integrations/openfoodfacts'
import { callAi, getAiStatus } from '@/lib/integrations/ai'

export const runtime = 'nodejs'
export const maxDuration = 90

export async function POST(req: Request) {
  const auth = await guardApi(req, { admin: true })
  if (auth.response) return auth.response
  const body = await readJsonBody(req, 32 * 1024)
  const target = String(body.target || '')
  const started = Date.now()

  try {
    if (target === 'usda') {
      const r = await searchUsdaFoods('banana', { pageSize: 2, forceRefresh: true, dataTypes: ['SR Legacy'] })
      return jsonOk({ ok: true, latencyMs: Date.now() - started, details: `USDA respondeu com ${r.items.length} alimento(s) SR Legacy reais (ex: ${r.items[0]?.name || 'n/d'}).` })
    }
    if (target === 'off') {
      const r = await getOffProductByBarcode('7894900011159')
      return jsonOk({
        ok: true,
        latencyMs: Date.now() - started,
        details: r.found ? `Open Food Facts online. Produto de teste: ${r.food?.name || 'encontrado'} (calorias/100g: ${r.food?.calories_100g ?? 'não declarado'}).` : 'Open Food Facts online (produto de teste não listado).',
      })
    }
    if (target === 'ai') {
      const st = getAiStatus()
      if (!st.configured) return jsonError(st.detail, 503, 'AI_NOT_CONFIGURED')
      const r = await callAi({
        systemPrompt: 'Responda apenas com a palavra OK em texto puro.',
        messages: [{ role: 'user', content: 'Teste de conexão do NUTRIX.' }],
        jsonMode: false,
        temperature: 0,
        userId: auth.user.id,
        feature: 'assistant_chat',
      })
      return jsonOk({ ok: true, latencyMs: Date.now() - started, details: `IA online via ${r.provider} (${r.model}). Resposta: "${r.text.slice(0, 50)}". Tokens usados: ${r.totalTokens}.` })
    }
    return jsonError('Alvo de teste inválido (use usda, off ou ai).', 400)
  } catch (err: any) {
    return jsonOk({ ok: false, latencyMs: Date.now() - started, details: err?.message || 'Falha no teste de conexão.', code: err?.code || 'ERROR' })
  }
}
