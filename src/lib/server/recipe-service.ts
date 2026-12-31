import { params, type DbExecutor } from '../db/client'
import { findFoodById } from '../db/food-repo'

export interface ValidRecipeIngredient {
  foodId: number
  quantityG: number
}

export interface RecipeWriteInput {
  name: string
  servings: number
  description?: string | null
  prepTimeMin?: number | null
  instructions?: string | null
  totalWeightG?: number | null
  ingredients: ValidRecipeIngredient[]
}

/**
 * Valida os ingredientes de uma receita contra o catálogo visível ao usuário.
 * Reutilizado pela criação avulsa de receita e pelo cadastro atômico da calculadora.
 */
export async function validateRecipeIngredients(userId: number, rawIngs: unknown): Promise<ValidRecipeIngredient[]> {
  const list = Array.isArray(rawIngs) ? rawIngs : []
  if (list.length === 0) throw new Error('Adicione pelo menos um ingrediente à receita.')
  const valid: ValidRecipeIngredient[] = []
  for (const ing of list.slice(0, 40)) {
    const foodId = Number((ing as any)?.foodId)
    const food = await findFoodById(foodId, userId)
    if (!food) throw new Error(`Ingrediente inválido (ID ${(ing as any)?.foodId}).`)
    const quantityG = Number((ing as any)?.quantityG)
    if (!Number.isFinite(quantityG) || quantityG <= 0 || quantityG > 10000) {
      throw new Error(`Quantidade inválida para ${food.name}.`)
    }
    valid.push({ foodId: food.id, quantityG })
  }
  return valid
}

/** Insere receita + ingredientes dentro da transação recebida (não abre transação própria). */
export async function insertRecipeTx(tx: DbExecutor, userId: number, input: RecipeWriteInput): Promise<number> {
  const sumG = input.ingredients.reduce((s, i) => s + i.quantityG, 0)
  const totalWeightG =
    input.totalWeightG !== undefined && input.totalWeightG !== null && Number.isFinite(Number(input.totalWeightG)) && Number(input.totalWeightG) > 0
      ? Number(input.totalWeightG)
      : sumG
  const r = await tx.run(
    `INSERT INTO recipes (owner_id, name, description, servings, prep_time_min, instructions, total_weight_g) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    params([
      userId,
      input.name,
      input.description ?? null,
      input.servings,
      input.prepTimeMin ?? null,
      input.instructions ?? null,
      totalWeightG,
    ]),
  )
  const recipeId = Number(r.lastInsertRowid)
  for (const ing of input.ingredients) {
    await tx.run(
      `INSERT INTO recipe_ingredients (recipe_id, food_id, quantity_g, notes) VALUES (?, ?, ?, ?)`,
      params([recipeId, ing.foodId, ing.quantityG, null]),
    )
  }
  return recipeId
}
