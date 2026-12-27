import { guardApi } from '@/lib/server/guard'
import { cleanString, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { findFoodById } from '@/lib/db/food-repo'
import { runSql } from '@/lib/db/client'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const body = await readJsonBody(req, 32 * 1024)
  const foodId = Number(body.foodId)
  const issueType = cleanString(body.issueType, 40) || 'incorrect_nutrition'
  if (!Number.isInteger(foodId) || foodId <= 0) return jsonError('Alimento inválido.', 400)
  const food = await findFoodById(foodId, auth.user.id)
  if (!food) return jsonError('Alimento não encontrado.', 404)

  const allowed = ['incorrect_nutrition', 'duplicate', 'wrong_prep_state', 'outdated_label', 'other']
  const normalizedIssue = allowed.includes(issueType) ? issueType : 'other'
  const payload = {
    details: cleanString(body.details, 1000),
    suggestedCalories: body.suggestedCalories ? Number(body.suggestedCalories) : null,
    duplicateOfId: body.duplicateOfId ? Number(body.duplicateOfId) : null,
  }
  await runSql(
    `INSERT INTO food_corrections (food_id, reported_by, issue_type, payload_json, status) VALUES (?, ?, ?, ?, 'pending')`,
    foodId,
    auth.user.id,
    normalizedIssue,
    JSON.stringify(payload),
  )
  return jsonOk({ ok: true, message: 'Obrigado! Sua correção foi enviada para análise da equipe de curadoria nutricional.' }, 201)
}
