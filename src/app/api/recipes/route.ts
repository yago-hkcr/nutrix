import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryAll, withTransaction } from '@/lib/db/client'
import { computeRecipeDetail } from '@/lib/server/diary-service'
import { insertRecipeTx, validateRecipeIngredients } from '@/lib/server/recipe-service'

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
    const validIngs = await validateRecipeIngredients(auth.user.id, body.ingredients)
    const totalWeightG = body.totalWeightG !== undefined ? Number(body.totalWeightG) : null
    if (totalWeightG !== null && (!Number.isFinite(totalWeightG) || totalWeightG <= 0 || totalWeightG > 100000)) {
      return jsonError('Peso final da receita inválido.', 400)
    }

    const id = await withTransaction((tx) =>
      insertRecipeTx(tx, auth.user.id, {
        name,
        servings,
        description: body.description ? String(body.description).slice(0, 500) : null,
        prepTimeMin: body.prepTimeMin ? Math.min(600, Number(body.prepTimeMin)) : null,
        instructions: body.instructions ? String(body.instructions).slice(0, 3000) : null,
        totalWeightG,
        ingredients: validIngs,
      }),
    )

    const created = (await queryAll(`SELECT * FROM recipes WHERE id = ?`, id))[0]
    return jsonOk({ recipe: await computeRecipeDetail(created, auth.user.id) }, 201)
  } catch (err) {
    return handleRouteError(err)
  }
}
