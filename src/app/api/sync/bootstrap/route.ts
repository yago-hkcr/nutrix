import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, rateLimit } from '@/lib/server/http'
import { queryAll } from '@/lib/db/client'
import { getCurrentGoal } from '@/lib/server/profile-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Hidratação inicial do banco local-first: devolve diário, hidratação e meta atuais
 * do usuário em formato de documentos locais. O cliente grava como registros limpos
 * (sem enfileirar alterações) e, a partir daí, passa a usar o banco do aparelho.
 */
export async function GET(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const rl = rateLimit(`sync:bootstrap:${auth.user.id}`, 60, 60_000)
    if (!rl.ok) return jsonError('Muitas hidratações em pouco tempo. Tente novamente em instantes.', 429, 'RATE_LIMITED')
    const uid = auth.user.id

    const [meals, items, water, goal] = await Promise.all([
      queryAll(`SELECT * FROM food_diary WHERE owner_id = ? ORDER BY entry_date ASC, id ASC`, uid) as Promise<any[]>,
      queryAll(
        `SELECT i.*,
                f.name AS f_name, f.prep_state AS f_prep_state, f.calories_100g AS f_calories_100g, f.protein_100g AS f_protein_100g,
                f.carbs_100g AS f_carbs_100g, f.fat_100g AS f_fat_100g, f.saturated_fat_100g AS f_saturated_fat_100g,
                f.fiber_100g AS f_fiber_100g, f.sugars_100g AS f_sugars_100g, f.sodium_mg_100g AS f_sodium_mg_100g,
                f.unit_weight_g AS f_unit_weight_g, f.serving_size_g AS f_serving_size_g, f.serving_label AS f_serving_label,
                f.category AS f_category, f.owner_id AS f_owner_id, s.code AS source_code, s.name AS source_name
         FROM food_diary_items i
         JOIN food_diary d ON d.id = i.diary_id
         LEFT JOIN food_items f ON f.id = i.food_id
         LEFT JOIN food_sources s ON s.id = f.source_id
         WHERE d.owner_id = ?
         ORDER BY i.id ASC`,
        uid,
      ) as Promise<any[]>,
      queryAll(`SELECT * FROM hydration_logs WHERE owner_id = ? ORDER BY log_date ASC, id ASC`, uid) as Promise<any[]>,
      getCurrentGoal(uid),
    ])

    const itemsByMeal = new Map<number, any[]>()
    for (const it of items) {
      const foodSnapshot = it.f_name
        ? {
            id: it.food_id,
            name: it.f_name,
            category: it.f_category,
            prep_state: it.f_prep_state,
            calories_100g: it.f_calories_100g,
            protein_100g: it.f_protein_100g,
            carbs_100g: it.f_carbs_100g,
            fat_100g: it.f_fat_100g,
            saturated_fat_100g: it.f_saturated_fat_100g,
            fiber_100g: it.f_fiber_100g,
            sugars_100g: it.f_sugars_100g,
            sodium_mg_100g: it.f_sodium_mg_100g,
            unit_weight_g: it.f_unit_weight_g,
            serving_size_g: it.f_serving_size_g,
            serving_label: it.f_serving_label,
            owner_id: it.f_owner_id,
            source_code: it.source_code || 'TACO',
            source_name: it.source_name || it.source_code || 'Banco de alimentos',
          }
        : null
      const list = itemsByMeal.get(it.diary_id) || []
      list.push({
        id: it.id,
        diary_id: it.diary_id,
        owner_id: it.owner_id,
        food_id: it.food_id,
        recipe_id: it.recipe_id,
        food_name: it.food_name,
        prep_state: it.prep_state,
        quantity_g: it.quantity_g,
        calories: it.calories,
        protein_g: it.protein_g,
        carbs_g: it.carbs_g,
        fat_g: it.fat_g,
        saturated_fat_g: it.saturated_fat_g,
        fiber_g: it.fiber_g,
        sodium_mg: it.sodium_mg,
        source_label: it.source_label,
        confidence: it.confidence,
        food_snapshot: foodSnapshot,
      })
      itemsByMeal.set(it.diary_id, list)
    }

    const diary = meals.map((m) => ({
      id: m.id,
      entry_date: m.entry_date,
      meal_type: m.meal_type,
      meal_label: m.meal_label,
      photo_id: m.photo_id,
      notes: m.notes,
      created_at: m.created_at,
      updated_at: m.updated_at,
      items: itemsByMeal.get(m.id) || [],
    }))

    return jsonOk({
      userId: uid,
      diary,
      water: water.map((w) => ({
        id: w.id,
        log_date: w.log_date,
        logged_at: w.logged_at,
        amount_ml: w.amount_ml,
        source: w.source,
        notes: w.notes,
        created_at: w.created_at,
      })),
      goal,
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
