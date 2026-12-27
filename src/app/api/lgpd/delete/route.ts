import { NextResponse } from 'next/server'
import { guardApi } from '@/lib/server/guard'
import { jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { queryOne, runSql } from '@/lib/db/client'
import { verifyPassword } from '@/lib/auth/password'
import { clearCookieOptions } from '@/lib/auth/session'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const body = await readJsonBody(req, 16 * 1024)
  const password = String(body.password || '')
  const confirmText = String(body.confirmText || '').toUpperCase()
  if (confirmText !== 'EXCLUIR') {
    return jsonError('Digite EXCLUIR para confirmar a exclusão definitiva da conta e de todos os dados pessoais.', 400)
  }
  const user = await queryOne<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = ?`, auth.user.id)
  if (!user || !verifyPassword(password, user.password_hash)) {
    return jsonError('Senha incorreta. A conta não foi excluída.', 401)
  }

  // Exclusão definitiva com cascata (ON DELETE CASCADE em todas as tabelas pessoais) — LGPD Art. 18, VI
  await runSql(`DELETE FROM users WHERE id = ?`, auth.user.id)
  const res = NextResponse.json({ deleted: true })
  res.cookies.set(clearCookieOptions())
  return res
}

void jsonOk
