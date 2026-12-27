import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody, todayStr } from '@/lib/server/http-helpers-bridge'
import { queryAll, queryOne, runSql, parseJson } from '@/lib/db/client'
import { getProfile, getCurrentGoal, profileRowToAthleteInput, upsertGoalFromNutrition } from '@/lib/server/profile-service'
import { calculateNutrition } from '@/lib/nutrition/engine'
import type { Objective } from '@/lib/nutrition/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const current = await getCurrentGoal(auth.user.id)
  const history = await queryAll(`SELECT id, objective, calories_kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml, bmr_kcal, tdee_kcal, method_bmr, effective_from, reason, created_at, is_current FROM nutrition_goals WHERE owner_id = ? ORDER BY id DESC LIMIT 30`, auth.user.id)
  return jsonOk({ current, history })
}

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 64 * 1024)
    const row = await getProfile(auth.user.id)
    if (!row || !row.age || !row.height_cm || !row.weight_kg) {
      return jsonError('Complete o perfil do atleta antes de calcular metas.', 400, 'PROFILE_INCOMPLETE')
    }
    const input = profileRowToAthleteInput(row)
    if (body.objective && typeof body.objective === 'string') input.objective = body.objective as Objective

    if (body.mode === 'manual') {
      // Metas personalizadas pelo usuário — validadas contra pisos de segurança
      const nutrition = calculateNutrition(input)
      const calories = Number(body.calories)
      const protein = Number(body.protein)
      const carbs = Number(body.carbs)
      const fat = Number(body.fat)
      const water = Number(body.waterMl || nutrition.waterDailyAvgMl)
      if (![calories, protein, carbs, fat, water].every((n) => Number.isFinite(n) && n >= 0)) {
        return jsonError('Valores numéricos inválidos.', 400)
      }
      const minFloor = input.sex === 'female' ? Math.max(1200, nutrition.bmr * 0.9) : Math.max(1500, nutrition.bmr * 0.95)
      if (calories < minFloor || calories > 8000) {
        return jsonError(`Meta calórica fora da faixa segura (${Math.round(minFloor)} a 8.000 kcal). Proteção contra restrição excessiva ativa.`, 400, 'CALORIE_FLOOR')
      }
      if (!nutrition.prescriptionAllowed && (input.objective === 'weight_loss' || input.objective === 'definition')) {
        return jsonError('Prescrição calórica personalizada bloqueada por proteção clínica. Consulte um nutricionista.', 403, 'CLINICAL_PROTECTED')
      }
      const macroKcal = protein * 4 + carbs * 4 + fat * 9
      if (Math.abs(macroKcal - calories) > Math.max(80, calories * 0.08)) {
        return jsonError(`Os macronutrientes informados somam ${Math.round(macroKcal)} kcal (4/4/9), incompatível com a meta de ${calories} kcal.`, 400, 'MACRO_MISMATCH')
      }
      const customBreakdown = {
        ...nutrition,
        targetCalories: Math.round(calories),
        macroCalories: Math.round(macroKcal),
        macros: {
          protein: { grams: protein, perKg: Math.round((protein / input.weightKg) * 100) / 100, kcal: protein * 4, pct: Math.round(((protein * 4) / macroKcal) * 1000) / 10 },
          carbs: { grams: carbs, perKg: Math.round((carbs / input.weightKg) * 100) / 100, kcal: carbs * 4, pct: Math.round(((carbs * 4) / macroKcal) * 1000) / 10 },
          fat: { grams: fat, perKg: Math.round((fat / input.weightKg) * 100) / 100, kcal: fat * 9, pct: Math.round(((fat * 9) / macroKcal) * 1000) / 10 },
        },
        fiberG: Math.round(Number(body.fiber || nutrition.fiberG)),
        waterDailyAvgMl: Math.round(water),
        warnings: [...nutrition.warnings, { code: 'USER_CUSTOM_GOAL', severity: 'info' as const, title: 'Meta personalizada pelo usuário', message: 'Metas definidas manualmente devem ser revisadas com um nutricionista. A plataforma verifica apenas pisos básicos de segurança.' }],
      }
      await runSql(`UPDATE athlete_profiles SET objective = ?, updated_at = datetime('now') WHERE user_id = ?`, input.objective, auth.user.id)
      const id = await upsertGoalFromNutrition(auth.user.id, customBreakdown, input.objective, 'Meta personalizada pelo usuário')
      void queryOne
      return jsonOk({ id, current: await getCurrentGoal(auth.user.id), nutrition: customBreakdown })
    }

    const nutrition = calculateNutrition(input)
    await runSql(`UPDATE athlete_profiles SET objective = ?, updated_at = datetime('now') WHERE user_id = ?`, input.objective, auth.user.id)
    const id = await upsertGoalFromNutrition(auth.user.id, nutrition, input.objective, body.reason ? String(body.reason).slice(0, 150) : 'Recalculo solicitado pelo usuário')
    void todayStr
    void parseJson
    return jsonOk({ id, current: await getCurrentGoal(auth.user.id), nutrition })
  } catch (err) {
    return handleRouteError(err)
  }
}
