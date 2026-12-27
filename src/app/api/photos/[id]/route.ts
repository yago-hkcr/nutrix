import { guardApi } from '@/lib/server/guard'
import { jsonError } from '@/lib/server/http'
import { queryOne } from '@/lib/db/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await guardApi(req)
  if (auth.response) return auth.response
  const { id: rawId } = await ctx.params
  const id = Number(rawId)
  const row = await queryOne(`SELECT mime_type, data FROM meal_photos WHERE id = ? AND owner_id = ?`, id, auth.user.id) as any
  if (!row) return jsonError('Foto não encontrada ou sem permissão.', 404)
  const bytes = new Uint8Array(row.data)
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mime_type,
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, max-age=3600',
      'Content-Disposition': 'inline; filename="refeicao.jpg"',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
