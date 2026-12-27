import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { getCurrentGoal, getProfile, profileToPublic } from '@/lib/server/profile-service'
import { runSql } from '@/lib/db/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const profile = await getProfile(auth.user.id)
  const goal = await getCurrentGoal(auth.user.id)
  return jsonOk({ profile: profileToPublic(profile), currentGoal: goal })
}

export async function PUT(req: Request) {
  try {
    const auth = await guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 128 * 1024)

    // Campos seguros editáveis diretamente sem recalcular dieta (idioma, país, unidades, meta de peso desejada)
    if (body.locale !== undefined) {
      const loc = body.locale === 'en' ? 'en' : 'pt-BR'
      await runSql(`UPDATE users SET locale = ?, updated_at = datetime('now') WHERE id = ?`, loc, auth.user.id)
    }
    const profile = await getProfile(auth.user.id)
    if (profile && (body.targetWeightKg !== undefined || body.unitSystem !== undefined || body.country !== undefined || body.monthlyBudgetBrl !== undefined || body.climate !== undefined || body.budgetLevel !== undefined)) {
      await runSql(
        `UPDATE athlete_profiles SET
          target_weight_kg = COALESCE(?, target_weight_kg),
          unit_system = COALESCE(?, unit_system),
          country = COALESCE(?, country),
          monthly_budget_brl = COALESCE(?, monthly_budget_brl),
          climate = COALESCE(?, climate),
          budget_level = COALESCE(?, budget_level),
          updated_at = datetime('now')
         WHERE user_id = ?`,
        body.targetWeightKg !== undefined ? Number(body.targetWeightKg) : null,
        body.unitSystem ? String(body.unitSystem) : null,
        body.country ? String(body.country) : null,
        body.monthlyBudgetBrl !== undefined ? Number(body.monthlyBudgetBrl) : null,
        body.climate ? String(body.climate) : null,
        body.budgetLevel ? String(body.budgetLevel) : null,
        auth.user.id,
      )
    }

    const updatedProfile = await getProfile(auth.user.id)
    return jsonOk({ profile: profileToPublic(updatedProfile), currentGoal: await getCurrentGoal(auth.user.id) })
  } catch (err) {
    return handleRouteError(err)
  }
}
