import { NextResponse } from 'next/server'
import { queryOne, runSql } from '../../../../lib/db/client'
import { hashPassword } from '../../../../lib/auth/password'
import { createSession, sessionCookieOptions } from '../../../../lib/auth/session'
import { checkCsrfOrigin, cleanString, getClientIp, jsonError, jsonOk, rateLimit, readJsonBody, handleRouteError } from '../../../../lib/server/http'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const csrf = checkCsrfOrigin(req)
    if (csrf) return csrf

    const ip = getClientIp(req)
    const rl = rateLimit(`register:${ip}`, 6, 10 * 60 * 1000)
    if (!rl.ok) return jsonError(`Muitas tentativas de cadastro. Aguarde ${rl.retryAfterSec}s.`, 429, 'RATE_LIMITED')

    const body = await readJsonBody(req, 64 * 1024)
    const name = cleanString(body.name, 100)
    const email = cleanString(body.email, 160).toLowerCase()
    const password = typeof body.password === 'string' ? body.password : ''
    const lgpdConsent = body.lgpdConsent === true

    if (name.length < 2) return jsonError('Informe seu nome completo (mínimo 2 caracteres).', 400)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return jsonError('Informe um e-mail válido.', 400)
    if (password.length < 8) return jsonError('A senha deve ter pelo menos 8 caracteres.', 400)
    if (!lgpdConsent) {
      return jsonError('É necessário aceitar os Termos e a Política de Privacidade (LGPD) para criar sua conta.', 400, 'LGPD_CONSENT_REQUIRED')
    }

    const existing = await queryOne(`SELECT id FROM users WHERE email = ? COLLATE NOCASE`, email)
    if (existing) return jsonError('Já existe uma conta com este e-mail. Faça login.', 409, 'EMAIL_EXISTS')

    const passwordHash = hashPassword(password)
    const countRow = await queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM users`)
    const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    // Primeiro usuário do ambiente recebe papel admin para administrar a plataforma; também e-mails em ADMIN_EMAILS.
    const role = (countRow && countRow.c === 0) || adminEmails.includes(email) ? 'admin' : 'user'

    const nowIso = new Date().toISOString()
    const res = await runSql(
      `INSERT INTO users (name, email, password_hash, role, locale, created_at, updated_at, last_login_at) VALUES (?, ?, ?, ?, 'pt-BR', ?, ?, ?)`,
      name,
      email,
      passwordHash,
      role,
      nowIso,
      nowIso,
      nowIso,
    )
    const userId = res.lastInsertRowid
    await runSql(`INSERT INTO athlete_profiles (user_id, full_name, lgpd_consent_at, updated_at) VALUES (?, ?, ?, ?)`, userId, name, nowIso, nowIso)

    const { token, expiresAt } = await createSession(userId, ip, req.headers.get('user-agent') || '')
    const user = { id: userId, name, email, role, status: 'active', locale: 'pt-BR', created_at: nowIso }
    const response = NextResponse.json({ user, isFirstAdmin: role === 'admin', lgpdNote: 'Seus dados são armazenados com isolamento por usuário e proteção de sessão.' })
    response.cookies.set(sessionCookieOptions(req, token, expiresAt))
    return response
  } catch (err) {
    return handleRouteError(err)
  }
}
