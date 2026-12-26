import { NextResponse } from 'next/server'
import { clearCookieOptions, destroySession } from '../../../../lib/auth/session'
import { checkCsrfOrigin } from '../../../../lib/server/http'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const csrf = checkCsrfOrigin(req)
  if (csrf) return csrf
  destroySession(req)
  const res = NextResponse.json({ ok: true })
  res.cookies.set(clearCookieOptions())
  return res
}
