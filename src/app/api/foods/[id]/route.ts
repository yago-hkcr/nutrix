import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody, toNumberOrNull } from '@/lib/server/http'
import { findFoodById, getPortionsForFood, getExtraNutrients, getAllVisibleFoods } from '@/lib/db/food-repo'
import { queryAll, runSql, todayStr, withTransaction } from '@/lib/db/client'
import { findSubstitutions } from '@/lib/nutrition/substitutions'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const id = Number(rawId)
  if (!Number.isInteger(id) || id <= 0) return jsonError('ID inválido.', 400)
  const food = await findFoodById(id, auth.user.id)
  if (!food) return jsonError('Alimento não encontrado ou não disponível para você.', 404)
  const portions = await getPortionsForFood(id)
  // Modo leve (usado pelos seletores de quantidade): devolve só o necessário para montar as porções,
  // sem calcular substituições — resposta ~4x mais rápida em banco remoto.
  if (new URL(req.url).searchParams.get('fields') === 'portions') {
    return jsonOk({
      food: {
        id: food.id,
        name: food.name,
        category: food.category,
        unit_weight_g: food.unit_weight_g,
        serving_size_g: food.serving_size_g,
        serving_label: food.serving_label,
        prep_state: food.prep_state,
      },
      portions,
    })
  }
  const similar = findSubstitutions(food, 100, await getAllVisibleFoods(auth.user.id), {}, 5)
  return jsonOk({
    food,
    portions,
    nutrients: await getExtraNutrients(id),
    similar: similar.map((s) => ({ food: s.food, grams: s.grams, similarityPct: s.similarityPct, reason: s.reason })),
  })
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const { id: rawId } = await ctx.params
    const id = Number(rawId)
    const food = await findFoodById(id, auth.user.id)
    if (!food) return jsonError('Alimento não encontrado.', 404)
    if (food.owner_id !== null && food.owner_id !== auth.user.id && auth.user.role !== 'admin') {
      return jsonError('Sem permissão para editar este alimento.', 403)
    }
    if (food.owner_id === null && auth.user.role !== 'admin') {
      return jsonError('Apenas administradores podem editar o catálogo global. Crie um alimento personalizado ou envie uma correção.', 403, 'ADMIN_ONLY_GLOBAL_EDIT')
    }

    const body = await readJsonBody(req, 64 * 1024)
    const kcal = body.calories !== undefined ? toNumberOrNull(body.calories, 0, 920) : food.calories_100g
    const p = body.protein !== undefined ? toNumberOrNull(body.protein, 0, 100) : food.protein_100g
    const c = body.carbs !== undefined ? toNumberOrNull(body.carbs, 0, 100) : food.carbs_100g
    const f = body.fat !== undefined ? toNumberOrNull(body.fat, 0, 100) : food.fat_100g

    await runSql(
      `UPDATE food_items SET
        name = COALESCE(?, name),
        brand = COALESCE(?, brand),
        calories_100g = COALESCE(?, calories_100g),
        protein_100g = ?, carbs_100g = ?, fat_100g = ?,
        fiber_100g = COALESCE(?, fiber_100g),
        prep_state = COALESCE(?, prep_state),
        updated_at = datetime('now')
       WHERE id = ?`,
      body.name ? String(body.name).slice(0, 160) : null,
      body.brand !== undefined ? String(body.brand).slice(0, 100) : null,
      kcal,
      p,
      c,
      f,
      body.fiber !== undefined ? toNumberOrNull(body.fiber, 0, 100) : food.fiber_100g,
      body.prepState ? String(body.prepState) : null,
      id,
    )
    return jsonOk({ food: await findFoodById(id, auth.user.id) })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const id = Number(rawId)
  const food = await findFoodById(id, auth.user.id)
  if (!food) return jsonError('Alimento não encontrado.', 404)
  if (food.owner_id !== null && food.owner_id !== auth.user.id) {
    return jsonError('Sem permissão para excluir este alimento.', 403)
  }
  if (food.owner_id === null && auth.user.role !== 'admin') {
    return jsonError('Apenas administradores podem excluir itens do catálogo global.', 403)
  }
  await runSql(`DELETE FROM food_items WHERE id = ?`, id)
  return jsonOk({ deleted: true })
}

void queryAll
void todayStr
void withTransaction
