import type { NextResponse } from 'next/server'
import { requireUser, requireAdmin, type SessionUser } from '../auth/session'
import { checkCsrfOrigin } from './http'

export type GuardResult =
  | { user: SessionUser; response?: undefined }
  | { user?: undefined; response: NextResponse }

export async function guardApi(req: Request, opts?: { admin?: boolean }): Promise<GuardResult> {
  const csrf = checkCsrfOrigin(req)
  if (csrf) return { response: csrf }
  if (opts?.admin) return requireAdmin(req)
  return requireUser(req)
}
