import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { getProfile, profileRowToAthleteInput } from '@/lib/server/profile-service'
import { calculateNutrition } from '@/lib/nutrition/engine'
import { executeGeneratePlan } from '@/lib/server/planner-service'
import { OBJECTIVES } from '@/lib/nutrition/types'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 64 * 1024)
    const profile = await getProfile(auth.user.id)
    if (!profile || !profile.onboarding_completed || !profile.age || !profile.height_cm || !profile.weight_kg) {
      return jsonError('Complete seu perfil e avaliação inicial no Onboarding antes de gerar dietas.', 400, 'PROFILE_INCOMPLETE')
    }

    const input = profileRowToAthleteInput(profile)
    if (body.objective && OBJECTIVES.some((o) => o.value === body.objective)) input.objective = body.objective
    if (body.mealsPerDay !== undefined) input.mealsPerDay = Math.max(2, Math.min(6, Number(body.mealsPerDay) || input.mealsPerDay))
    if (Array.isArray(body.desiredMeals)) input.desiredMeals = body.desiredMeals.length ? body.desiredMeals : undefined
    if (body.budgetLevel && ['low', 'medium', 'high'].includes(body.budgetLevel)) input.budgetLevel = body.budgetLevel
    if (body.allergiesExtra && Array.isArray(body.allergiesExtra)) input.allergies = [...(input.allergies || []), ...body.allergiesExtra]

    const nutrition = calculateNutrition(input)
    if (!nutrition.prescriptionAllowed) {
      return jsonError(
        'Por segurança clínica, o gerador automático de dietas está bloqueado para o seu perfil (menoridade, gestação, histórico de transtorno alimentar ou proteção clínica associada). Você ainda pode registrar refeições manualmente e consultar um nutricionista.',
        422,
        'CLINICAL_PRESCRIPTION_BLOCKED',
        { clinicalFlags: nutrition.clinicalFlags, warnings: nutrition.warnings },
      )
    }

    const scope = body.scope === 'weekly' ? 'weekly' : 'daily'
    const result = await executeGeneratePlan(auth.user.id, input, nutrition, scope, body.name, body.startDate, body.seed)
    return jsonOk(result, 201)
  } catch (err) {
    return handleRouteError(err)
  }
}
