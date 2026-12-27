import { queryOne, runSql, parseJson, todayStr, withTransaction, params, type DbExecutor } from '../db/client'
import { calculateNutrition } from '../nutrition/engine'
import type { ActivityLevel, AthleteInput, Climate, Intensity, MealType, Objective, Sex } from '../nutrition/types'

export interface ProfileRow {
  user_id: number
  full_name: string | null
  age: number | null
  sex: string | null
  height_cm: number | null
  weight_kg: number | null
  country: string | null
  unit_system: string | null
  body_fat_pct: number | null
  muscle_mass_kg: number | null
  lean_mass_kg: number | null
  circumferences_json: string
  sport: string | null
  weekly_workouts: number
  avg_workout_duration_min: number
  intensity: string
  workout_times_json: string
  experience_level: string | null
  non_exercise_activity: string
  climate: string
  allergies_json: string
  intolerances_json: string
  preferences_json: string
  religious_restrictions_json: string
  disliked_foods_json: string
  monthly_budget_brl: number | null
  budget_level: string
  meals_per_day: number
  desired_meals_json: string
  health_conditions_json: string
  pregnant: number
  eating_disorder_history: number
  objective: string
  target_weight_kg: number | null
  lgpd_consent_at: string | null
  onboarding_completed: number
  updated_at: string
}

export async function getProfile(userId: number): Promise<ProfileRow | null> {
  return (await queryOne<ProfileRow>(`SELECT * FROM athlete_profiles WHERE user_id = ?`, userId)) ?? null
}

export function profileRowToAthleteInput(row: ProfileRow): AthleteInput {
  return {
    fullName: row.full_name || undefined,
    age: Number(row.age ?? 0),
    sex: (row.sex as Sex) || 'male',
    heightCm: Number(row.height_cm ?? 0),
    weightKg: Number(row.weight_kg ?? 0),
    country: row.country || 'Brasil',
    unitSystem: (row.unit_system as 'metric' | 'imperial') || 'metric',
    bodyFatPct: row.body_fat_pct,
    muscleMassKg: row.muscle_mass_kg,
    leanMassKg: row.lean_mass_kg,
    sport: row.sport || undefined,
    weeklyWorkouts: Number(row.weekly_workouts ?? 0),
    avgWorkoutDurationMin: Number(row.avg_workout_duration_min ?? 60),
    intensity: (row.intensity as Intensity) || 'moderate',
    workoutTimes: parseJson<string[]>(row.workout_times_json, []),
    experienceLevel: (row.experience_level as any) || undefined,
    nonExerciseActivity: (row.non_exercise_activity as ActivityLevel) || 'light',
    climate: (row.climate as Climate) || 'temperate',
    allergies: parseJson<string[]>(row.allergies_json, []),
    intolerances: parseJson<string[]>(row.intolerances_json, []),
    preferences: parseJson<string[]>(row.preferences_json, []),
    religiousRestrictions: parseJson<string[]>(row.religious_restrictions_json, []),
    dislikedFoods: parseJson<string[]>(row.disliked_foods_json, []),
    mealsPerDay: Number(row.meals_per_day ?? 4),
    desiredMeals: parseJson<MealType[]>(row.desired_meals_json, []),
    healthConditions: parseJson<string[]>(row.health_conditions_json, []),
    pregnant: Boolean(row.pregnant),
    eatingDisorderHistory: Boolean(row.eating_disorder_history),
    objective: (row.objective as Objective) || 'hypertrophy',
    targetWeightKg: row.target_weight_kg,
    budgetLevel: (row.budget_level as 'low' | 'medium' | 'high') || 'medium',
  }
}

export function profileToPublic(row: ProfileRow | null) {
  if (!row) return null
  return {
    userId: row.user_id,
    fullName: row.full_name,
    age: row.age,
    sex: row.sex,
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    country: row.country,
    unitSystem: row.unit_system,
    bodyFatPct: row.body_fat_pct,
    muscleMassKg: row.muscle_mass_kg,
    leanMassKg: row.lean_mass_kg,
    circumferences: parseJson<Record<string, number>>(row.circumferences_json, {}),
    sport: row.sport,
    weeklyWorkouts: row.weekly_workouts,
    avgWorkoutDurationMin: row.avg_workout_duration_min,
    intensity: row.intensity,
    workoutTimes: parseJson<string[]>(row.workout_times_json, []),
    experienceLevel: row.experience_level,
    nonExerciseActivity: row.non_exercise_activity,
    climate: row.climate,
    allergies: parseJson<string[]>(row.allergies_json, []),
    intolerances: parseJson<string[]>(row.intolerances_json, []),
    preferences: parseJson<string[]>(row.preferences_json, []),
    religiousRestrictions: parseJson<string[]>(row.religious_restrictions_json, []),
    dislikedFoods: parseJson<string[]>(row.disliked_foods_json, []),
    monthlyBudgetBrl: row.monthly_budget_brl,
    budgetLevel: row.budget_level,
    mealsPerDay: row.meals_per_day,
    desiredMeals: parseJson<MealType[]>(row.desired_meals_json, []),
    healthConditions: parseJson<string[]>(row.health_conditions_json, []),
    pregnant: Boolean(row.pregnant),
    eatingDisorderHistory: Boolean(row.eating_disorder_history),
    objective: row.objective,
    targetWeightKg: row.target_weight_kg,
    lgpdConsentAt: row.lgpd_consent_at,
    onboardingCompleted: Boolean(row.onboarding_completed),
    updatedAt: row.updated_at,
  }
}

export async function upsertGoalFromNutrition(
  userId: number,
  nutrition: ReturnType<typeof calculateNutrition>,
  objective: string,
  reason: string,
): Promise<number> {
  return withTransaction(async (tx) => {
    await tx.run(`UPDATE nutrition_goals SET is_current = 0 WHERE owner_id = ? AND is_current = 1`, params([userId]))
    const res = await tx.run(
      `INSERT INTO nutrition_goals
        (owner_id, objective, calories_kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml, bmr_kcal, tdee_kcal, exercise_kcal, lean_mass_kg, method_bmr, method_tdee, breakdown_json, effective_from, reason, is_current)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      params([
        userId,
        objective,
        nutrition.targetCalories,
        nutrition.macros.protein.grams,
        nutrition.macros.carbs.grams,
        nutrition.macros.fat.grams,
        nutrition.fiberG,
        nutrition.waterDailyAvgMl,
        nutrition.bmr,
        nutrition.tdee,
        nutrition.exerciseKcalNetPerDay,
        nutrition.leanMassKg,
        nutrition.bmrMethod,
        nutrition.tdeeMethod,
        JSON.stringify(nutrition),
        todayStr(),
        reason,
      ]),
    )
    return Number(res.lastInsertRowid)
  })
}

export async function getCurrentGoal(userId: number) {
  const row = (await queryOne(`SELECT * FROM nutrition_goals WHERE owner_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1`, userId)) as any
  if (!row) return null
  return {
    ...row,
    breakdown: parseJson(row.breakdown_json, null),
  }
}

export async function saveProfileAndGoal(tx: DbExecutor, userId: number, input: AthleteInput, nutrition: ReturnType<typeof calculateNutrition>, extra?: {
  country?: string
  unitSystem?: string
  monthlyBudgetBrl?: number | null
  circumferences?: Record<string, number>
  experienceLevel?: string
  climate?: string
  nonExerciseActivity?: string
}) {
  const p = (v: unknown): string | null => (v === undefined || v === null || v === '' ? null : String(v))
  const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  await tx.run(
    `INSERT INTO athlete_profiles (
      user_id, full_name, age, sex, height_cm, weight_kg, country, unit_system, body_fat_pct, muscle_mass_kg, lean_mass_kg,
      circumferences_json, sport, weekly_workouts, avg_workout_duration_min, intensity, workout_times_json, experience_level,
      non_exercise_activity, climate, allergies_json, intolerances_json, preferences_json, religious_restrictions_json,
      disliked_foods_json, monthly_budget_brl, budget_level, meals_per_day, desired_meals_json, health_conditions_json,
      pregnant, eating_disorder_history, objective, target_weight_kg, onboarding_completed, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      full_name=excluded.full_name, age=excluded.age, sex=excluded.sex, height_cm=excluded.height_cm, weight_kg=excluded.weight_kg,
      country=excluded.country, unit_system=excluded.unit_system, body_fat_pct=excluded.body_fat_pct, muscle_mass_kg=excluded.muscle_mass_kg,
      lean_mass_kg=excluded.lean_mass_kg, circumferences_json=excluded.circumferences_json, sport=excluded.sport,
      weekly_workouts=excluded.weekly_workouts, avg_workout_duration_min=excluded.avg_workout_duration_min,
      intensity=excluded.intensity, workout_times_json=excluded.workout_times_json, experience_level=excluded.experience_level,
      non_exercise_activity=excluded.non_exercise_activity, climate=excluded.climate, allergies_json=excluded.allergies_json,
      intolerances_json=excluded.intolerances_json, preferences_json=excluded.preferences_json,
      religious_restrictions_json=excluded.religious_restrictions_json, disliked_foods_json=excluded.disliked_foods_json,
      monthly_budget_brl=excluded.monthly_budget_brl, budget_level=excluded.budget_level, meals_per_day=excluded.meals_per_day,
      desired_meals_json=excluded.desired_meals_json, health_conditions_json=excluded.health_conditions_json,
      pregnant=excluded.pregnant, eating_disorder_history=excluded.eating_disorder_history, objective=excluded.objective,
      target_weight_kg=excluded.target_weight_kg, onboarding_completed=1, updated_at=datetime('now')`,
    params([
      userId,
      p(input.fullName),
      input.age,
      input.sex,
      input.heightCm,
      input.weightKg,
      extra?.country || input.country || 'Brasil',
      extra?.unitSystem || input.unitSystem || 'metric',
      numOrNull(input.bodyFatPct),
      numOrNull(input.muscleMassKg),
      numOrNull(input.leanMassKg),
      JSON.stringify(extra?.circumferences || {}),
      p(input.sport),
      input.weeklyWorkouts,
      input.avgWorkoutDurationMin,
      input.intensity || 'moderate',
      JSON.stringify(input.workoutTimes || []),
      p(extra?.experienceLevel || input.experienceLevel),
      extra?.nonExerciseActivity || input.nonExerciseActivity || 'light',
      extra?.climate || input.climate || 'temperate',
      JSON.stringify(input.allergies || []),
      JSON.stringify(input.intolerances || []),
      JSON.stringify(input.preferences || []),
      JSON.stringify(input.religiousRestrictions || []),
      JSON.stringify(input.dislikedFoods || []),
      numOrNull(extra?.monthlyBudgetBrl),
      input.budgetLevel || 'medium',
      input.mealsPerDay || 4,
      JSON.stringify(input.desiredMeals || []),
      JSON.stringify(input.healthConditions || []),
      input.pregnant ? 1 : 0,
      input.eatingDisorderHistory ? 1 : 0,
      input.objective,
      numOrNull(input.targetWeightKg),
      1,
    ]),
  )
  void runSql
}

export async function recordBodyMeasurementFromProfile(
  userId: number,
  input: AthleteInput,
  circumferences?: Record<string, number>,
  measuredAt?: string,
): Promise<void> {
  await runSql(
    `INSERT INTO body_measurements (user_id, measured_at, weight_kg, body_fat_pct, muscle_mass_kg, lean_mass_kg, neck_cm, waist_cm, hip_cm, chest_cm, arm_cm, thigh_cm, calf_cm, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    userId,
    measuredAt || todayStr(),
    input.weightKg,
    input.bodyFatPct ?? null,
    input.muscleMassKg ?? null,
    input.leanMassKg ?? null,
    circumferences?.neck ?? null,
    circumferences?.waist ?? null,
    circumferences?.hip ?? null,
    circumferences?.chest ?? null,
    circumferences?.arm ?? null,
    circumferences?.thigh ?? null,
    circumferences?.calf ?? null,
    'Registro do perfil / onboarding',
  )
  await runSql(
    `INSERT INTO progress_history (owner_id, recorded_at, weight_kg, body_fat_pct, lean_mass_kg, waist_cm, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    userId,
    measuredAt || todayStr(),
    input.weightKg,
    input.bodyFatPct ?? null,
    input.leanMassKg ?? null,
    circumferences?.waist ?? null,
    'Evolução corporal',
  )
}
