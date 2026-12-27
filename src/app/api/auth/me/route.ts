import { getSessionUser } from '../../../../lib/auth/session'
import { jsonOk } from '../../../../lib/server/http'
import { getProfile, getCurrentGoal, profileToPublic } from '../../../../lib/server/profile-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const user = await getSessionUser(req)
  if (!user) return jsonOk({ authenticated: false, user: null })
  const profile = await getProfile(user.id)
  const goal = await getCurrentGoal(user.id)
  return jsonOk({
    authenticated: true,
    user,
    profile: profileToPublic(profile),
    currentGoal: goal,
  })
}
