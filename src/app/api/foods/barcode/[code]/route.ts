import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, rateLimit } from '@/lib/server/http'
import { findFoodByBarcode, getPortionsForFood } from '@/lib/db/food-repo'
import { getOffProductByBarcode } from '@/lib/integrations/openfoodfacts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const { code: raw } = await ctx.params
    const clean = String(raw || '').replace(/\D/g, '')
    if (clean.length < 6 || clean.length > 18) {
      return jsonError('Código de barras inválido (use entre 6 e 18 dígitos).', 400, 'INVALID_BARCODE')
    }

    const rl = rateLimit(`barcode:${auth.user.id}`, 30, 60 * 1000)
    if (!rl.ok) return jsonError('Muitas consultas de código de barras em sequência. Aguarde alguns segundos.', 429, 'RATE_LIMITED')

    // 1. Busca no banco local (catálogo global + produtos privados do próprio usuário)
    const local = await findFoodByBarcode(clean, auth.user.id)
    if (local) {
      return jsonOk({ food: local, found: true, origin: 'local_db', portions: await getPortionsForFood(local.id) })
    }

    // 2. Consulta Open Food Facts real
    const { food, found } = await getOffProductByBarcode(clean)
    if (!found || !food) {
      return jsonOk({
        food: null,
        found: false,
        origin: 'none',
        message: `O código ${clean} não foi encontrado na Open Food Facts nem no banco local. Você pode cadastrar este produto manualmente usando as informações do rótulo.`,
      })
    }
    return jsonOk({ food, found: true, origin: 'open_food_facts', portions: await getPortionsForFood(food.id) })
  } catch (err) {
    return handleRouteError(err)
  }
}
