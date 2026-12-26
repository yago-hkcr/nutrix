import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { queryOne, runSql } from '../db/client'

export const SESSION_COOKIE = 'nutrix_session'
const SESSION_DAYS = 30

export interface SessionUser {
  id: number
  name: string
  email: string
  role: 'user' | 'admin'
  status: string
  locale: string
  created_at: string
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex')
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    try {
      out[key] = decodeURIComponent(val)
    } catch {
      out[key] = val
    }
  }
  return out
}

export function createSession(userId: number, ip?: string, userAgent?: string): { token: string; expiresAt: Date } {
  const token = crypto.randomBytes(32).toString('base64url')
  const tokenHash = sha256(token)
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  runSql(
    `INSERT INTO auth_sessions (user_id, token_hash, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?)`,
    userId,
    tokenHash,
    expiresAt.toISOString(),
    (ip || '').slice(0, 64) || null,
    (userAgent || '').slice(0, 200) || null,
  )
  return { token, expiresAt }
}

export function sessionCookieOptions(req: Request, token: string, expiresAt: Date) {
  const proto = req.headers.get('x-forwarded-proto')
  const isHttps = proto === 'https'
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isHttps,
    path: '/',
    expires: expiresAt,
  }
}

export function getSessionUser(req: Request): SessionUser | null {
  const token = parseCookies(req.headers.get('cookie'))[SESSION_COOKIE]
  if (!token || token.length < 20) return null
  const tokenHash = sha256(token)
  const row = queryOne<SessionUser & { expires_at: string }>(
    `SELECT u.id, u.name, u.email, u.role, u.status, u.locale, u.created_at, s.expires_at
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND u.status = 'active'`,
    tokenHash,
  )
  if (!row) return null
  if (new Date(row.expires_at).getTime() < Date.now()) {
    runSql(`DELETE FROM auth_sessions WHERE token_hash = ?`, tokenHash)
    return null
  }
  const { expires_at: _exp, ...user } = row
  void _exp
  return user
}

export function destroySession(req: Request) {
  const token = parseCookies(req.headers.get('cookie'))[SESSION_COOKIE]
  if (token) runSql(`DELETE FROM auth_sessions WHERE token_hash = ?`, sha256(token))
}

export function clearCookieOptions() {
  return { name: SESSION_COOKIE, value: '', httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge: 0 }
}

export function requireUser(req: Request): { user: SessionUser; response?: undefined } | { user?: undefined; response: NextResponse } {
  const user = getSessionUser(req)
  if (!user) {
    return {
      response: NextResponse.json(
        { error: 'Sessão expirada ou não autenticado. Faça login para continuar.', code: 'UNAUTHORIZED' },
        { status: 401 },
      ),
    }
  }
  return { user }
}

export function requireAdmin(
  req: Request,
): { user: SessionUser; response?: undefined } | { user?: undefined; response: NextResponse } {
  const auth = requireUser(req)
  if (auth.response) return auth
  if (auth.user.role !== 'admin') {
    return {
      response: NextResponse.json(
        { error: 'Acesso restrito a administradores. Permissão negada.', code: 'FORBIDDEN_ADMIN' },
        { status: 403 },
      ),
    }
  }
  return { user: auth.user }
}
