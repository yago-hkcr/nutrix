import { guardApi } from '@/lib/server/guard'
import { cleanString, isValidDateStr, jsonError, jsonOk, readJsonBody, toNumberOrNull } from '@/lib/server/http'
import { queryAll, runSql, todayStr } from '@/lib/db/client'
import { estimateMet } from '@/lib/nutrition/engine'
import { getProfile } from '@/lib/server/profile-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const url = new URL(req.url)
  const start = url.searchParams.get('start')
  const end = url.searchParams.get('end')
  let rows
  if (start && isValidDateStr(start) && end && isValidDateStr(end)) {
    rows = await queryAll(`SELECT * FROM training_sessions WHERE owner_id = ? AND session_date BETWEEN ? AND ? ORDER BY session_date DESC, id DESC`, auth.user.id, start, end)
  } else {
    rows = await queryAll(`SELECT * FROM training_sessions WHERE owner_id = ? ORDER BY session_date DESC, id DESC LIMIT 100`, auth.user.id)
  }
  const totalMin = rows.reduce((a: number, r: any) => a + Number(r.duration_min || 0), 0)
  const totalEstKcal = rows.reduce((a: number, r: any) => a + Number(r.calories_burned_est || 0), 0)
  return jsonOk({ sessions: rows, summary: { count: rows.length, totalMin: Math.round(totalMin), totalEstKcal: Math.round(totalEstKcal) } })
}

export async function POST(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const body = await readJsonBody(req, 64 * 1024)
  const modality = cleanString(body.modality, 80) || 'Musculação'
  const durationMin = toNumberOrNull(body.durationMin, 1, 600)
  if (!durationMin) return jsonError('Duração do treino inválida (1 a 600 min).', 400)
  const intensity = ['low', 'moderate', 'high', 'very_high'].includes(body.intensity) ? body.intensity : 'moderate'
  const sessionDate = body.sessionDate && isValidDateStr(String(body.sessionDate)) ? String(body.sessionDate) : todayStr()

  const profile = await getProfile(auth.user.id)
  const weightKg = profile?.weight_kg || 70
  const met = estimateMet(modality, intensity)
  // Gasto líquido estimado (acima do metabolismo de repouso)
  const estKcal = Math.round(((met - 1) * 3.5 * weightKg * durationMin) / 200)
  const pse = toNumberOrNull(body.perceivedExertion, 0, 10)

  const res = await runSql(
    `INSERT INTO training_sessions (owner_id, session_date, start_time, modality, duration_min, intensity, perceived_exertion, calories_burned_est, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    auth.user.id,
    sessionDate,
    body.startTime ? String(body.startTime).slice(0, 5) : null,
    modality,
    durationMin,
    intensity,
    pse,
    estKcal,
    body.notes ? cleanString(body.notes, 400) : null,
  )
  return jsonOk({ id: res.lastInsertRowid, caloriesBurnedEst: estKcal, estimateNote: 'Gasto calórico é uma estimativa MET baseada em peso e duração, não uma medição metabólica direta.' }, 201)
}

export async function DELETE(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const id = Number(new URL(req.url).searchParams.get('id'))
  const res = await runSql(`DELETE FROM training_sessions WHERE id = ? AND owner_id = ?`, id, auth.user.id)
  if (res.changes === 0) return jsonError('Treino não encontrado ou sem permissão.', 404)
  return jsonOk({ deleted: true })
}
