import { guardApi } from '@/lib/server/guard'
import { cleanString, handleRouteError, jsonError, jsonOk, readJsonBody, toNumberOrNull } from '@/lib/server/http'
import { findFoodById, getPortionsForFood, getExtraNutrients, upsertFoodRecordTx, getAllVisibleFoods, logSync } from '@/lib/db/food-repo'
import { queryOne, withTransaction } from '@/lib/db/client'
import { FOOD_CATEGORIES } from '@/lib/nutrition/types'
import { normalizeText } from '@/lib/nutrition/food-search'
import { computeRecipeDetail } from '@/lib/server/diary-service'
import { insertRecipeTx, validateRecipeIngredients, type ValidRecipeIngredient } from '@/lib/server/recipe-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 128 * 1024)

    const name = cleanString(body.name, 160)
    if (name.length < 2) return jsonError('Nome do alimento é obrigatório.', 400)
    const category = FOOD_CATEGORIES.some((c) => c.value === body.category) ? String(body.category) : 'other'
    const prepStates = ['raw', 'cooked', 'baked', 'fried', 'processed', 'prepared', 'dry', 'unknown']
    const prepState = prepStates.includes(body.prepState) ? body.prepState : 'unknown'

    const kcal = toNumberOrNull(body.calories, 0, 920)
    const protein = toNumberOrNull(body.protein, 0, 100)
    const carbs = toNumberOrNull(body.carbs, 0, 100)
    const fat = toNumberOrNull(body.fat, 0, 100)
    if (kcal === null) return jsonError('Calorias por 100 g são obrigatórias (entre 0 e 920 kcal — limite físico próximo a 884 kcal de gordura pura).', 400)
    if (protein === null || carbs === null || fat === null) {
      return jsonError('Informe proteínas, carboidratos e gorduras por 100 g (obrigatórios para cálculo nutricional preciso).', 400)
    }

    // Cadastro opcional de receita na MESMA transação do alimento personalizado (usado pela calculadora).
    const recipeRaw = body.recipe && typeof body.recipe === 'object' ? (body.recipe as any) : null
    let recipeInput: { servings: number; totalWeightG: number | null; ingredients: ValidRecipeIngredient[] } | null = null
    if (recipeRaw) {
      const servings = Number(recipeRaw.servings ?? 1)
      if (!Number.isFinite(servings) || servings <= 0 || servings > 100) return jsonError('Número de porções inválido.', 400)
      const totalWeightG = recipeRaw.totalWeightG !== undefined && recipeRaw.totalWeightG !== null ? Number(recipeRaw.totalWeightG) : null
      if (totalWeightG !== null && (!Number.isFinite(totalWeightG) || totalWeightG <= 0 || totalWeightG > 100000)) {
        return jsonError('Peso final da receita inválido.', 400)
      }
      recipeInput = {
        servings,
        totalWeightG,
        ingredients: await validateRecipeIngredients(auth.user.id, recipeRaw.ingredients),
      }
    }

    // Detecção de duplicidade antes de salvar (a menos que allowDuplicate=true confirmado)
    if (!body.allowDuplicate) {
      const nq = normalizeText(name)
      const bc = body.barcode ? String(body.barcode).replace(/\D/g, '') : ''
      const candidates = (await getAllVisibleFoods(auth.user.id))
        .filter((f) => {
          if (bc && f.barcode && String(f.barcode) === bc) return true
          const fn = normalizeText(f.name)
          return fn === nq || (nq.length >= 5 && (fn.includes(nq) || nq.includes(fn)))
        })
        .slice(0, 5)
      if (candidates.length > 0) {
        return jsonError('Encontramos alimentos semelhantes ou com o mesmo código de barras. Confira antes de criar um duplicado.', 409, 'DUPLICATE_CANDIDATES', {
          candidates,
        })
      }
    }

    const isAdmin = auth.user.role === 'admin'
    const makeGlobal = isAdmin && body.global === true

    const payload = {
      sourceCode: 'CUSTOM' as const,
      externalId: makeGlobal ? `custom-global-${Date.now()}` : null,
      name,
      category,
      brand: cleanString(body.brand, 100) || null,
      barcode: body.barcode ? String(body.barcode).replace(/\D/g, '') || null : null,
      calories_100g: kcal,
      protein_100g: protein,
      carbs_100g: carbs,
      fat_100g: fat,
      fiber_100g: toNumberOrNull(body.fiber, 0, 100),
      saturated_fat_100g: toNumberOrNull(body.saturatedFat, 0, 100),
      sugars_100g: toNumberOrNull(body.sugars, 0, 100),
      sodium_mg_100g: toNumberOrNull(body.sodiumMg, 0, 100000),
      serving_size_g: toNumberOrNull(body.servingSizeG, 1, 2000) ?? 100,
      serving_label: cleanString(body.servingLabel, 80) || '100 g',
      unit_weight_g: toNumberOrNull(body.unitWeightG, 0.5, 2000),
      prep_state: prepState,
      country: cleanString(body.country, 60) || 'BR',
      budget_tier: (['low', 'medium', 'high'].includes(body.budgetTier) ? body.budgetTier : 'medium') as 'low' | 'medium' | 'high',
      allergens: Array.isArray(body.allergens) ? body.allergens.map(String).slice(0, 20) : [],
      ownerId: makeGlobal ? null : auth.user.id,
      verified: 1,
      reference_label: makeGlobal ? 'Alimento verificado cadastrado pelo administrador' : 'Cadastro próprio (rótulo informado pelo usuário)',
      portions: Array.isArray(body.portions)
        ? body.portions
            .map((p: any) => ({ label: String(p.label).slice(0, 80), weight_g: Number(p.weight_g) || 100 }))
            .filter((p: any) => p.weight_g > 0)
            .slice(0, 10)
        : undefined,
    }

    // Alimento e receita são confirmados juntos; qualquer falha reverte os dois.
    const txResult = await withTransaction(async (tx) => {
      const foodResult = await upsertFoodRecordTx(tx, payload)
      let recipeId: number | null = null
      if (recipeInput) {
        recipeId = await insertRecipeTx(tx, auth.user.id, {
          name,
          servings: recipeInput.servings,
          totalWeightG: recipeInput.totalWeightG,
          ingredients: recipeInput.ingredients,
        })
      }
      return { foodResult, recipeId }
    })
    const id = txResult.foodResult.id

    await logSync({
      source: 'CUSTOM',
      operation: 'create_custom_food',
      query: name,
      status: 'ok',
      itemsSynced: 1,
      triggeredBy: `user:${auth.user.id}`,
    })

    const created = await findFoodById(id, auth.user.id)
    let recipe = null
    if (txResult.recipeId) {
      const row = await queryOne(`SELECT * FROM recipes WHERE id = ?`, txResult.recipeId)
      if (row) recipe = await computeRecipeDetail(row, auth.user.id)
    }
    return jsonOk({ food: created, portions: await getPortionsForFood(id), extraNutrients: await getExtraNutrients(id), recipe }, 201)
  } catch (err) {
    return handleRouteError(err)
  }
}
