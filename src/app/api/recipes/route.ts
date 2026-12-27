import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryAll, runSql, withTransaction, params } from '@/lib/db/client'
import { findFoodById } from '@/lib/db/food-repo'
import { computeRecipeDetail } from '@/lib/server/diary-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const rows = await queryAll(`SELECT * FROM recipes WHERE owner_id = ? OR is_public = 1 ORDER BY created_at DESC, id DESC`, auth.user.id) as any[]
  const recipes = await Promise.all(rows.map((r) => computeRecipeDetail(r, auth.user.id)))
  return jsonOk({ recipes })
}

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 256 * 1024)
    const name = String(body.name || '').trim().slice(0, 120)
    const servings = Number(body.servings || 1)
    if (name.length < 2) return jsonError('Informe o nome da receita.', 400)
    if (!Number.isFinite(servings) || servings <= 0 || servings > 100) return jsonError('Número de porções inválido.', 400)
    const rawIngs = Array.isArray(body.ingredients) ? body.ingredients : []
    if (rawIngs.length === 0) return jsonError('Adicione pelo menos um ingrediente à receita.', 400)

    const validIngs: { foodId: number; quantityG: number }[] = []
    for (const ing of rawIngs.slice(0, 40)) {
      const f = await findFoodById(Number(ing.foodId), auth.user.id)
      if (!f) throw new Error(`Ingrediente inválido (ID ${ing.foodId}).`)
      const q = Number(ing.quantityG)
      if (!Number.isFinite(q) || q <= 0 || q > 10000) throw new Error(`Quantidade inválida para ${f.name}.`)
      validIngs.push({ foodId: f.id, quantityG: q })
    }

    const id = await withTransaction(async (tx) => {
      const r = await tx.run(
        `INSERT INTO recipes (owner_id, name, description, servings, prep_time_min, instructions, total_weight_g) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params([
          auth.user.id,
          name,
          body.description ? String(body.description).slice(0, 500) : null,
          servings,
          body.prepTimeMin ? Math.min(600, Number(body.prepTimeMin)) : null,
          body.instructions ? String(body.instructions).slice(0, 3000) : null,
          validIngs.reduce((s, i) => s + i.quantityG, 0),
        ]),
      )
      const recipeId = Number(r.lastInsertRowid)
      for (const ing of validIngs) {
        await tx.run(`INSERT INTO recipe_ingredients (recipe_id, food_id, quantity_g, notes) VALUES (?, ?, ?, ?)`, params([recipeId, ing.foodId, ing.quantityG, null]))
      }
      return recipeId
    })

    const created = (await queryAll(`SELECT * FROM recipes WHERE id = ?`, id))[0]
    void runSql
    return jsonOk({ recipe: await computeRecipeDetail(created, auth.user.id) }, 201)
  } catch (err) {
    return handleRouteError(err)
  }
}
