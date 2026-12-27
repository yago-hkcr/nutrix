import { guardApi } from '@/lib/server/guard'
import { cleanString, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryAll, queryOne, runSql } from '@/lib/db/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const auth = await guardApi(req, { admin: true })
  if (auth.response) return auth.response
  const url = new URL(req.url)
  const page = Math.max(1, Number(url.searchParams.get('page') || 1))
  const q = cleanString(url.searchParams.get('q') || '', 80)
  const pageSize = 20
  const offset = (page - 1) * pageSize
  const like = `%${q}%`
  const rows = await queryAll(
    `SELECT u.id, u.name, u.email, u.role, u.status, u.locale, u.created_at, u.last_login_at,
            p.onboarding_completed, p.sport, p.objective, p.weight_kg,
            (SELECT COUNT(*) FROM food_diary d WHERE d.owner_id = u.id) as meals_count
     FROM users u LEFT JOIN athlete_profiles p ON p.user_id = u.id
     WHERE (? = '' OR u.name LIKE ? OR u.email LIKE ?)
     ORDER BY u.id DESC LIMIT ? OFFSET ?`,
    q,
    like,
    like,
    pageSize,
    offset,
  )
  const totalRow = await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM users WHERE (? = '' OR name LIKE ? OR email LIKE ?)`, q, like, like)
  return jsonOk({ users: rows, total: totalRow?.c ?? 0, page, pageSize })
}

export async function PATCH(req: Request) {
  const auth = await guardApi(req, { admin: true })
  if (auth.response) return auth.response
  const body = await readJsonBody(req, 32 * 1024)
  const userId = Number(body.userId)
  const action = String(body.action || '')
  const target = await queryOne<{ id: number; role: string; status: string }>(`SELECT id, role, status FROM users WHERE id = ?`, userId)
  if (!target) return jsonError('Usuário não encontrado.', 404)

  if (action === 'set_role') {
    if (userId === auth.user.id) return jsonError('Por segurança, você não pode remover o seu próprio papel de administrador.', 400, 'SELF_LOCKOUT')
    const role = body.role === 'admin' ? 'admin' : 'user'
    await runSql(`UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?`, role, userId)
  } else if (action === 'suspend' || action === 'activate') {
    if (userId === auth.user.id) return jsonError('Você não pode suspender sua própria conta.', 400, 'SELF_LOCKOUT')
    const status = action === 'suspend' ? 'suspended' : 'active'
    await runSql(`UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?`, status, userId)
    if (status === 'suspended') await runSql(`DELETE FROM auth_sessions WHERE user_id = ?`, userId)
  } else {
    return jsonError('Ação administrativa inválida.', 400)
  }
  return jsonOk({ ok: true })
}
