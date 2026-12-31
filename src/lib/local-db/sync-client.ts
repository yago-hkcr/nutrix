'use client'

import type { LocalFirstDb } from './engine'

/**
 * Hidratação inicial do banco local a partir do servidor (diário + hidratação + meta).
 * Só roda uma vez por usuário/aparelho e nunca sobrescreve edições locais pendentes.
 */
export async function hydrateLocalFromServer(db: LocalFirstDb, userId: number): Promise<{ hydrated: boolean; imported: number }> {
  const marker = `u${userId}_hydrated`
  if (await db.getMeta<number>(marker)) return { hydrated: false, imported: 0 }
  const res = await fetch('/api/sync/bootstrap', { credentials: 'same-origin', cache: 'no-store' })
  if (!res.ok) throw new Error(`Falha ao hidratar o banco local (HTTP ${res.status}).`)
  const data = await res.json()
  let imported = 0
  const diaryCol = `u${userId}_diary`
  for (const doc of Array.isArray(data.diary) ? data.diary : []) {
    const id = String(doc.id)
    const existing = await db.get(diaryCol, id)
    if (existing?.dirty || existing?.conflict) continue
    await db.put(diaryCol, id, doc, { sync: false })
    imported += 1
  }
  const waterCol = `u${userId}_water`
  for (const doc of Array.isArray(data.water) ? data.water : []) {
    const id = String(doc.id)
    const existing = await db.get(waterCol, id)
    if (existing?.dirty || existing?.conflict) continue
    await db.put(waterCol, id, doc, { sync: false })
    imported += 1
  }
  if (data.goal) await db.put(`u${userId}_goal`, 'current', data.goal, { sync: false })
  await db.setMeta(marker, Date.now())
  return { hydrated: true, imported }
}
