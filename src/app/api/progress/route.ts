import { guardApi } from '@/lib/server/guard'
import { jsonOk } from '@/lib/server/http'
import { queryAll, queryOne, todayStr, dateStrOffset } from '@/lib/db/client'
import { getProfile, getCurrentGoal, profileToPublic } from '@/lib/server/profile-service'
import { loadDiaryByDate } from '@/lib/server/diary-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Data (YYYY-MM-DD) no fuso do aplicativo, N dias atrás (não depende do fuso do servidor). */
function daysAgoStr(n: number): string {
  return dateStrOffset(-n)
}

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const uid = auth.user.id
  const today = todayStr()
  const start14 = daysAgoStr(13)

  const profile = await getProfile(uid)
  const goal = await getCurrentGoal(uid)

  const measurements = await queryAll(
    `SELECT * FROM body_measurements WHERE user_id = ? ORDER BY measured_at ASC, id ASC LIMIT 300`,
    uid,
  ) as any[]

  // Peso inicial real: primeira avaliação de peso registrada (não inventado)
  const initialWeight = measurements.find((m) => m.weight_kg != null)?.weight_kg ?? null
  const currentWeight = profile?.weight_kg ?? measurements.filter((m) => m.weight_kg != null).slice(-1)[0]?.weight_kg ?? null
  const targetWeight = profile?.target_weight_kg ?? null

  const dailyRows = await queryAll(
    `SELECT d.entry_date as date,
            COALESCE(SUM(i.calories), 0) as calories,
            COALESCE(SUM(i.protein_g), 0) as protein,
            COALESCE(SUM(i.carbs_g), 0) as carbs,
            COALESCE(SUM(i.fat_g), 0) as fat,
            COALESCE(SUM(i.fiber_g), 0) as fiber,
            COUNT(DISTINCT d.id) as meals
     FROM food_diary d
     JOIN food_diary_items i ON i.diary_id = d.id
     WHERE d.owner_id = ? AND d.entry_date BETWEEN ? AND ?
     GROUP BY d.entry_date
     ORDER BY d.entry_date ASC`,
    uid,
    start14,
    today,
  ) as any[]

  const waterRows = await queryAll(
    `SELECT log_date as date, COALESCE(SUM(amount_ml), 0) as ml FROM hydration_logs WHERE owner_id = ? AND log_date BETWEEN ? AND ? GROUP BY log_date`,
    uid,
    start14,
    today,
  ) as any[]
  const waterMap = new Map(waterRows.map((w) => [w.date, Number(w.ml)]))

  // Série contínua de 14 dias para gráficos (zeros reais para dias sem registro)
  const series: any[] = []
  for (let i = 13; i >= 0; i--) {
    const date = daysAgoStr(i)
    const r = dailyRows.find((x) => x.date === date)
    series.push({
      date,
      label: date.slice(8, 10) + '/' + date.slice(5, 7),
      calories: r ? Math.round(Number(r.calories)) : 0,
      protein: r ? Math.round(Number(r.protein) * 10) / 10 : 0,
      carbs: r ? Math.round(Number(r.carbs) * 10) / 10 : 0,
      fat: r ? Math.round(Number(r.fat) * 10) / 10 : 0,
      fiber: r ? Math.round(Number(r.fiber) * 10) / 10 : 0,
      meals: r ? Number(r.meals) : 0,
      waterMl: waterMap.get(date) ?? 0,
      logged: Boolean(r),
    })
  }

  const last7 = series.slice(-7)
  const loggedDays7 = last7.filter((d) => d.logged)
  const avgCalories7d = loggedDays7.length ? Math.round(loggedDays7.reduce((s, d) => s + d.calories, 0) / loggedDays7.length) : 0
  const avgProtein7d = loggedDays7.length ? Math.round((loggedDays7.reduce((s, d) => s + d.protein, 0) / loggedDays7.length) * 10) / 10 : 0
  const adherencePct = goal?.calories_kcal
    ? Math.round(
        (loggedDays7.reduce((s, d) => s + Math.max(0, 1 - Math.abs(d.calories - goal.calories_kcal) / goal.calories_kcal), 0) /
          last7.length) *
          100,
      )
    : 0

  // Treinos da semana corrente (segunda a hoje) — dia da semana calculado na data do app
  const todayNoon = new Date(`${today}T12:00:00Z`)
  const mondayOffset = (todayNoon.getUTCDay() + 6) % 7
  const mondayStr = daysAgoStr(mondayOffset)
  const trainingsWeek = await queryAll(
    `SELECT * FROM training_sessions WHERE owner_id = ? AND session_date >= ? ORDER BY session_date DESC`,
    uid,
    mondayStr,
  )
  const trainingsRecent = await queryAll(`SELECT * FROM training_sessions WHERE owner_id = ? ORDER BY session_date DESC, id DESC LIMIT 20`, uid)

  const todayDiary = await loadDiaryByDate(uid, today)
  const activePlan = await queryOne(`SELECT id, name, scope, objective, target_calories FROM meal_plans WHERE owner_id = ? AND is_active = 1 ORDER BY id DESC LIMIT 1`, uid)

  return jsonOk({
    profile: profileToPublic(profile),
    currentGoal: goal,
    kpis: {
      currentWeight,
      initialWeight,
      weightDelta: currentWeight != null && initialWeight != null ? Math.round((currentWeight - initialWeight) * 100) / 100 : null,
      targetWeight,
      weightChangeNeeded: currentWeight != null && targetWeight != null ? Math.round((targetWeight - currentWeight) * 100) / 10 : null,
      caloriesConsumedToday: Math.round(todayDiary.totals.calories),
      caloriesRemainingToday: goal ? Math.round(Number(goal.calories_kcal) - todayDiary.totals.calories) : null,
      proteinToday: Math.round(todayDiary.totals.protein * 10) / 10,
      carbsToday: Math.round(todayDiary.totals.carbs * 10) / 10,
      fatToday: Math.round(todayDiary.totals.fat * 10) / 10,
      fiberToday: Math.round(todayDiary.totals.fiber * 10) / 10,
      waterTodayMl: todayDiary.waterMl,
      workoutsThisWeek: trainingsWeek.length,
      trainingMinutesWeek: trainingsWeek.reduce((s: number, t: any) => s + Number(t.duration_min || 0), 0),
      avgCalories7d,
      avgProtein7d,
      loggedDays14: series.filter((d) => d.logged).length,
      adherencePct,
    },
    series14Days: series,
    weightHistory: measurements.filter((m) => m.weight_kg != null).map((m) => ({ date: m.measured_at, label: String(m.measured_at).slice(8, 10) + '/' + String(m.measured_at).slice(5, 7), weight: m.weight_kg, bodyFat: m.body_fat_pct })),
    circumferenceHistory: measurements.map((m) => ({
      date: m.measured_at,
      waist: m.waist_cm,
      chest: m.chest_cm,
      arm: m.arm_cm,
      hip: m.hip_cm,
      thigh: m.thigh_cm,
    })),
    trainingsRecent,
    activePlan: activePlan || null,
  })
}
