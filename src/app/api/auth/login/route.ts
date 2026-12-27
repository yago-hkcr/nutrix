import { NextResponse } from 'next/server'
import { queryOne, runSql } from '../../../../lib/db/client'
import { verifyPassword } from '../../../../lib/auth/password'
import { createSession, sessionCookieOptions } from '../../../../lib/auth/session'
import { checkCsrfOrigin, cleanString, getClientIp, jsonError, rateLimit, readJsonBody, handleRouteError } from '../../../../lib/server/http'
import { sha256 } from '../../../../lib/auth/session'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const csrf = checkCsrfOrigin(req)
    if (csrf) return csrf

    const ip = getClientIp(req)
    const body = await readJsonBody(req, 64 * 1024)
    const email = cleanString(body.email, 160).toLowerCase()
    const password = typeof body.password === 'string' ? body.password : ''

    const rlIp = rateLimit(`login:ip:${ip}`, 15, 10 * 60 * 1000)
    const rlEmail = rateLimit(`login:email:${sha256(email)}`, 8, 10 * 60 * 1000)
    if (!rlIp.ok || !rlEmail.ok) {
      return jsonError('Muitas tentativas de login. Aguarde alguns minutos antes de tentar novamente.', 429, 'RATE_LIMITED')
    }

    const user = await queryOne<{ id: number; name: string; email: string; password_hash: string; role: 'user' | 'admin'; status: string; locale: string; created_at: string }>(
      `SELECT id, name, email, password_hash, role, status, locale, created_at FROM users WHERE email = ? COLLATE NOCASE`,
      email,
    )
    // Sempre executa hash mesmo quando usuário inexistente (mitiga timing attack)
    const validHash = user?.password_hash || 'scrypt$00000000000000000000000000000000$' + '0'.repeat(128)
    const ok = verifyPassword(password, validHash)
    if (!user || !ok) {
      return jsonError('E-mail ou senha incorretos.', 401, 'INVALID_CREDENTIALS')
    }
    if (user.status !== 'active') {
      return jsonError('Esta conta está suspensa. Entre em contato com o administrador.', 403, 'ACCOUNT_SUSPENDED')
    }

    await runSql(`UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?`, new Date().toISOString(), new Date().toISOString(), user.id)
    const { token, expiresAt } = await createSession(user.id, ip, req.headers.get('user-agent') || '')
    const response = NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role, locale: user.locale, created_at: user.created_at } })
    response.cookies.set(sessionCookieOptions(req, token, expiresAt))
    return response
  } catch (err) {
    return handleRouteError(err)
  }
}
