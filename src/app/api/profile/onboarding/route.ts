import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { calculateNutrition, validateAthleteInput } from '@/lib/nutrition/engine'
import { withTransaction, runSql, todayStr, params } from '@/lib/db/client'
import { getProfile, profileToPublic, recordBodyMeasurementFromProfile, saveProfileAndGoal, upsertGoalFromNutrition } from '@/lib/server/profile-service'
import type { AthleteInput, Objective, Sex } from '@/lib/nutrition/types'
import { OBJECTIVES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 256 * 1024)

    const objectives = new Set(OBJECTIVES.map((o) => o.value))
    const input: AthleteInput = {
      fullName: String(body.fullName || auth.user.name).slice(0, 100),
      age: Number(body.age),
      sex: body.sex === 'female' ? 'female' : body.sex === 'male' ? 'male' : ('' as Sex),
      heightCm: Number(body.heightCm),
      weightKg: Number(body.weightKg),
      country: String(body.country || 'Brasil').slice(0, 60),
      unitSystem: body.unitSystem === 'imperial' ? 'imperial' : 'metric',
      bodyFatPct: body.bodyFatPct === null || body.bodyFatPct === '' || body.bodyFatPct === undefined ? null : Number(body.bodyFatPct),
      muscleMassKg: body.muscleMassKg === null || body.muscleMassKg === '' || body.muscleMassKg === undefined ? null : Number(body.muscleMassKg),
      leanMassKg: body.leanMassKg === null || body.leanMassKg === '' || body.leanMassKg === undefined ? null : Number(body.leanMassKg),
      sport: String(body.sport || 'Musculação').slice(0, 80),
      weeklyWorkouts: Number(body.weeklyWorkouts),
      avgWorkoutDurationMin: Number(body.avgWorkoutDurationMin),
      intensity: ['low', 'moderate', 'high', 'very_high'].includes(body.intensity) ? body.intensity : 'moderate',
      workoutTimes: Array.isArray(body.workoutTimes) ? body.workoutTimes.slice(0, 6) : [],
      experienceLevel: ['beginner', 'intermediate', 'advanced', 'elite'].includes(body.experienceLevel) ? body.experienceLevel : 'intermediate',
      nonExerciseActivity: ['sedentary', 'light', 'moderate', 'high', 'very_high'].includes(body.nonExerciseActivity) ? body.nonExerciseActivity : 'light',
      climate: ['temperate', 'hot', 'humid_hot'].includes(body.climate) ? body.climate : 'temperate',
      allergies: Array.isArray(body.allergies) ? body.allergies.map(String).slice(0, 30) : [],
      intolerances: Array.isArray(body.intolerances) ? body.intolerances.map(String).slice(0, 30) : [],
      preferences: Array.isArray(body.preferences) ? body.preferences.map(String).slice(0, 20) : [],
      religiousRestrictions: Array.isArray(body.religiousRestrictions) ? body.religiousRestrictions.map(String).slice(0, 20) : [],
      dislikedFoods: Array.isArray(body.dislikedFoods) ? body.dislikedFoods.map(String).slice(0, 30) : [],
      mealsPerDay: Math.max(2, Math.min(6, Number(body.mealsPerDay) || 4)),
      desiredMeals: Array.isArray(body.desiredMeals) && body.desiredMeals.length > 0 ? body.desiredMeals : undefined,
      healthConditions: Array.isArray(body.healthConditions) ? body.healthConditions.map(String).slice(0, 20) : [],
      pregnant: Boolean(body.pregnant),
      eatingDisorderHistory: Boolean(body.eatingDisorderHistory),
      objective: objectives.has(body.objective) ? body.objective : ('maintenance' as Objective),
      targetWeightKg: body.targetWeightKg === null || body.targetWeightKg === '' || body.targetWeightKg === undefined ? null : Number(body.targetWeightKg),
      budgetLevel: ['low', 'medium', 'high'].includes(body.budgetLevel) ? body.budgetLevel : 'medium',
    }

    const validation = validateAthleteInput(input)
    if (!validation.valid) {
      return jsonError(validation.errors.join(' '), 400, 'INVALID_PROFILE_INPUT', { errors: validation.errors })
    }

    const lgpdConsent = body.lgpdConsent !== false // consentimento já registrado no cadastro ou confirmado
    const existing = await getProfile(auth.user.id)
    if (!lgpdConsent && !existing?.lgpd_consent_at) {
      return jsonError('Consentimento LGPD é obrigatório para salvar dados de saúde.', 400)
    }

    const nutrition = calculateNutrition(input)
    const circumferences = body.circumferences && typeof body.circumferences === 'object' ? body.circumferences : {}

    await withTransaction(async (tx) => {
      await saveProfileAndGoal(tx, auth.user.id, input, nutrition, {
        country: input.country,
        unitSystem: input.unitSystem,
        monthlyBudgetBrl: body.monthlyBudgetBrl ? Number(body.monthlyBudgetBrl) : null,
        circumferences,
        experienceLevel: input.experienceLevel,
        climate: input.climate,
        nonExerciseActivity: input.nonExerciseActivity,
      })
      // Cria/atualiza snapshot da avaliação corporal atual (somente valores informados — nada inventado)
      const measuredAt = todayStr()
      await tx.run(`DELETE FROM body_measurements WHERE user_id = ? AND measured_at = ? AND notes LIKE 'Onboarding%'`, params([auth.user.id, measuredAt]))
      await tx.run(
        `INSERT INTO body_measurements (user_id, measured_at, weight_kg, body_fat_pct, muscle_mass_kg, lean_mass_kg, neck_cm, waist_cm, hip_cm, chest_cm, arm_cm, thigh_cm, calf_cm, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Onboarding — avaliação inicial')`,
        params([
          auth.user.id,
          measuredAt,
          input.weightKg,
          input.bodyFatPct ?? null,
          input.muscleMassKg ?? null,
          input.leanMassKg ?? null,
          circumferences.neck ?? null,
          circumferences.waist ?? null,
          circumferences.hip ?? null,
          circumferences.chest ?? null,
          circumferences.arm ?? null,
          circumferences.thigh ?? null,
          circumferences.calf ?? null,
        ]),
      )
    })

    const goalId = await upsertGoalFromNutrition(auth.user.id, nutrition, input.objective, 'Cálculo de metas a partir do perfil do atleta')
    await recordBodyMeasurementFromProfileProgressOnly(auth.user.id, input, circumferences)

    const profile = await getProfile(auth.user.id)
    return jsonOk({ profile: profileToPublic(profile), goalId, nutrition })
  } catch (err) {
    return handleRouteError(err)
  }
}

async function recordBodyMeasurementFromProfileProgressOnly(userId: number, input: AthleteInput, circ: Record<string, number>): Promise<void> {
  await runSql(
    `INSERT INTO progress_history (owner_id, recorded_at, weight_kg, body_fat_pct, lean_mass_kg, waist_cm, notes)
     VALUES (?, ?, ?, ?, ?, ?, 'Snapshot atualizado do perfil')`,
    userId,
    todayStr(),
    input.weightKg,
    input.bodyFatPct ?? null,
    input.leanMassKg ?? null,
    circ.waist ?? null,
  )
  void recordBodyMeasurementFromProfile
}
