import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryOne, runSql, withTransaction, params } from '@/lib/db/client'
import { findFoodById } from '@/lib/db/food-repo'
import { computeRecipeDetail } from '@/lib/server/diary-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const row = await queryOne(`SELECT * FROM recipes WHERE id = ? AND (owner_id = ? OR is_public = 1)`, Number(rawId), auth.user.id) as any
  if (!row) return jsonError('Receita não encontrada.', 404)
  return jsonOk({ recipe: await computeRecipeDetail(row, auth.user.id) })
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const { id: rawId } = await ctx.params
    const id = Number(rawId)
    const row = await queryOne(`SELECT * FROM recipes WHERE id = ? AND owner_id = ?`, id, auth.user.id) as any
    if (!row) return jsonError('Receita não encontrada ou sem permissão.', 404)
    const body = await readJsonBody(req, 128 * 1024)
    const servings = body.servings !== undefined ? Number(body.servings) : Number(row.servings)
    if (!Number.isFinite(servings) || servings <= 0) return jsonError('Porções inválidas.', 400)

    const validIngs: { foodId: number; quantityG: number }[] | null = Array.isArray(body.ingredients)
      ? await Promise.all(
          body.ingredients.map(async (ing: any) => {
            const f = await findFoodById(Number(ing.foodId), auth.user.id)
            if (!f) throw new Error('Ingrediente inválido.')
            const q = Number(ing.quantityG)
            if (!Number.isFinite(q) || q <= 0) throw new Error('Quantidade inválida.')
            return { foodId: f.id, quantityG: q }
          }),
        )
      : null

    await withTransaction(async (tx) => {
      await tx.run(
        `UPDATE recipes SET name = ?, servings = ?, description = ?, instructions = ?, total_weight_g = COALESCE(?, total_weight_g), updated_at = datetime('now') WHERE id = ? AND owner_id = ?`,
        params([
          body.name ? String(body.name).slice(0, 120) : row.name,
          servings,
          body.description !== undefined ? String(body.description).slice(0, 500) : row.description,
          body.instructions !== undefined ? String(body.instructions).slice(0, 3000) : row.instructions,
          validIngs ? validIngs.reduce((s, i) => s + i.quantityG, 0) : null,
          id,
          auth.user.id,
        ]),
      )
      if (validIngs) {
        await tx.run(`DELETE FROM recipe_ingredients WHERE recipe_id = ?`, params([id]))
        for (const ing of validIngs) {
          await tx.run(`INSERT INTO recipe_ingredients (recipe_id, food_id, quantity_g) VALUES (?, ?, ?)`, params([id, ing.foodId, ing.quantityG]))
        }
      }
    })
    const updated = await queryOne(`SELECT * FROM recipes WHERE id = ?`, id)
    void runSql
    return jsonOk({ recipe: await computeRecipeDetail(updated, auth.user.id) })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const res = await runSql(`DELETE FROM recipes WHERE id = ? AND owner_id = ?`, Number(rawId), auth.user.id)
  if (res.changes === 0) return jsonError('Receita não encontrada ou sem permissão.', 404)
  return jsonOk({ deleted: true })
}
