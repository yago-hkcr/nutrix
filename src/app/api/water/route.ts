import { guardApi } from '@/lib/server/guard'
import { isValidDateStr, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryAll, runSql, todayStr } from '@/lib/db/client'
import { getCurrentGoal } from '@/lib/server/profile-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const url = new URL(req.url)
  const date = url.searchParams.get('date') || todayStr()
  if (!isValidDateStr(date)) return jsonError('Data inválida.', 400)
  const logs = queryAll(`SELECT * FROM hydration_logs WHERE owner_id = ? AND log_date = ? ORDER BY logged_at DESC, id DESC`, auth.user.id, date)
  const sumRow = queryAll(`SELECT COALESCE(SUM(amount_ml), 0) as total FROM hydration_logs WHERE owner_id = ? AND log_date = ?`, auth.user.id, date) as any[]
  const goal = getCurrentGoal(auth.user.id)
  return jsonOk({ date, logs, totalMl: Number(sumRow[0]?.total || 0), targetMl: goal?.water_ml || null })
}

export async function POST(req: Request) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const body = await readJsonBody(req, 32 * 1024)
  const amountMl = Math.round(Number(body.amountMl))
  if (!Number.isFinite(amountMl) || amountMl < 10 || amountMl > 2000) {
    return jsonError('Quantidade de água inválida (informe entre 10 e 2.000 ml por registro).', 400)
  }
  const logDate = body.logDate && isValidDateStr(String(body.logDate)) ? String(body.logDate) : todayStr()
  const now = new Date()
  const loggedAt = body.loggedAt ? String(body.loggedAt).slice(0, 5) : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const res = runSql(
    `INSERT INTO hydration_logs (owner_id, log_date, logged_at, amount_ml, source, notes) VALUES (?, ?, ?, ?, ?, ?)`,
    auth.user.id,
    logDate,
    loggedAt,
    amountMl,
    String(body.source || 'water').slice(0, 30),
    body.notes ? String(body.notes).slice(0, 200) : null,
  )
  return jsonOk({ id: res.lastInsertRowid }, 201)
}

export async function DELETE(req: Request) {
  const auth = guardApi(req)
  if (auth.response) return auth.response
  const id = Number(new URL(req.url).searchParams.get('id'))
  const res = runSql(`DELETE FROM hydration_logs WHERE id = ? AND owner_id = ?`, id, auth.user.id)
  if (res.changes === 0) return jsonError('Registro não encontrado ou sem permissão.', 404)
  return jsonOk({ deleted: true })
}
