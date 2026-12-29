import { guardApi } from '@/lib/server/guard'
import { jsonOk } from '@/lib/server/http'
import { queryAll } from '@/lib/db/client'
import { findFoodById } from '@/lib/db/food-repo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Alimentos usados recentemente pelo usuário (extraídos do diário, de qualquer origem:
 * seletor, scanner, plano, receitas). Devolve o alimento completo e a última quantidade usada,
 * para o seletor oferecer "Recentes" e permitir adicionar de novo em outra refeição sem pesquisar.
 */
export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response

  const limit = Math.min(20, Math.max(1, Number(new URL(req.url).searchParams.get('limit') || '10') || 10))
  const rows = (await queryAll(
    `SELECT i.food_id as foodId, i.quantity_g as grams
       FROM food_diary_items i JOIN food_diary d ON d.id = i.diary_id
      WHERE d.owner_id = ? AND i.food_id IS NOT NULL
      ORDER BY i.id DESC LIMIT 160`,
    auth.user.id,
  )) as any[]

  const seen = new Set<number>()
  const recent: { food: any; grams: number }[] = []
  for (const r of rows) {
    const id = Number(r.foodId)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const food = await findFoodById(id, auth.user.id)
    if (!food) continue
    recent.push({ food, grams: Number(r.grams) > 0 ? Number(r.grams) : food.unit_weight_g || food.serving_size_g || 100 })
    if (recent.length >= limit) break
  }

  return jsonOk({ recent })
}
