import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getSessionUserByToken, SESSION_COOKIE } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

/**
 * Entrada rápida do APK/PWA: decide no servidor, sem carregar a landing inteira,
 * se o usuário já tem sessão. Com sessão vai direto ao dashboard; sem sessão, à landing.
 */
export default async function StartPage() {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  const user = token ? await getSessionUserByToken(token) : null
  redirect(user ? '/dashboard' : '/')
}
