import { guardApi } from '@/lib/server/guard'
import { handleRouteError, jsonError, jsonOk, readJsonBody } from '@/lib/server/http'
import { getDb } from '@/lib/db/client'
import { parseDataUrl, validateImageBuffer } from '@/lib/server/image-utils'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const auth = guardApi(req)
    if (auth.response) return auth.response
    const body = await readJsonBody(req, 6 * 1024 * 1024)
    if (!body.dataUrl) return jsonError('Nenhuma imagem enviada.', 400)
    const parsed = parseDataUrl(String(body.dataUrl))
    const check = validateImageBuffer(parsed.buffer, parsed.mimeType, 3 * 1024 * 1024)
    if (!check.ok) return jsonError(check.error, 400, 'INVALID_IMAGE')

    const db = getDb()
    const res = db
      .prepare(`INSERT INTO meal_photos (owner_id, mime_type, data, size_bytes) VALUES (?, ?, ?, ?)`)
      .run(auth.user.id, parsed.mimeType, parsed.buffer, parsed.buffer.length)
    const id = Number(res.lastInsertRowid)
    return jsonOk({ id, url: `/api/photos/${id}` }, 201)
  } catch (err) {
    return handleRouteError(err)
  }
}
