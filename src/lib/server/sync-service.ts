import { queryAll, withTransaction, parseJson, params } from '../db/client'
import { mirrorSyncChange } from './sync-mirror'

/**
 * NUTRIX Sync Hub — sincronização de documentos versionados por usuário.
 *
 * O dado principal fica no banco local do aparelho (local-first). O servidor guarda
 * apenas registros versionados para sincronizar entre dispositivos. Cada alteração
 * recebe uma versão monotônica por usuário; conflitos são detectados por baseVersion.
 */

export interface SyncPushChange {
  collection: string
  recordId: string
  data: unknown
  deleted: boolean
  baseVersion: number
  clientUpdatedAt: number
}

export interface SyncRecord {
  collection: string
  recordId: string
  data: unknown
  deleted: boolean
  version: number
  updatedAt: string
}

export interface SyncPushResult {
  collection: string
  recordId: string
  status: 'applied' | 'conflict'
  version: number
  record?: SyncRecord
}

export interface SyncPullResponse {
  records: SyncRecord[]
  cursor: number
  hasMore: boolean
}

const COLLECTION_RE = /^[a-z][a-z0-9_]{1,47}$/
const RECORD_ID_RE = /^-?[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/
const DEVICE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{7,99}$/
const MAX_CHANGES = 100
const MAX_DATA_BYTES = 64 * 1024
const MAX_PULL_LIMIT = 500

function validateChange(raw: unknown): SyncPushChange {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Alteração de sincronização inválida.')
  const c = raw as Record<string, unknown>
  const collection = String(c.collection || '')
  const recordId = String(c.recordId || '')
  if (!COLLECTION_RE.test(collection)) throw new Error(`Coleção inválida: ${collection || '(vazia)'}.`)
  if (!RECORD_ID_RE.test(recordId)) throw new Error(`ID de registro inválido em ${collection}.`)
  const deleted = c.deleted === true
  const baseVersion = Number(c.baseVersion ?? 0)
  if (!Number.isInteger(baseVersion) || baseVersion < 0) throw new Error(`baseVersion inválido em ${collection}:${recordId}.`)
  const clientUpdatedAt = Number(c.clientUpdatedAt ?? Date.now())
  if (!Number.isFinite(clientUpdatedAt) || clientUpdatedAt < 0) throw new Error(`clientUpdatedAt inválido em ${collection}:${recordId}.`)
  const data = deleted ? null : c.data
  if (!deleted) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`Dados inválidos em ${collection}:${recordId}.`)
    let serialized: string
    try {
      serialized = JSON.stringify(data)
    } catch {
      throw new Error(`Dados não serializáveis em ${collection}:${recordId}.`)
    }
    if (serialized.length > MAX_DATA_BYTES) throw new Error(`Registro grande demais em ${collection}:${recordId} (máx. 64 KB).`)
  }
  return { collection, recordId, data, deleted, baseVersion, clientUpdatedAt }
}

export function normalizeSyncDeviceId(raw: unknown): string {
  const deviceId = String(raw || '').trim()
  if (!DEVICE_ID_RE.test(deviceId)) throw new Error('deviceId inválido (use 8 a 100 caracteres: letras, números, ., _, :, -).')
  return deviceId
}

export function normalizeSyncChanges(raw: unknown): SyncPushChange[] {
  if (!Array.isArray(raw)) throw new Error('changes deve ser uma lista.')
  if (raw.length > MAX_CHANGES) throw new Error(`Envie no máximo ${MAX_CHANGES} alterações por lote.`)
  return raw.map(validateChange)
}

/** Aplica um lote de alterações com detecção de conflito por baseVersion (tudo em uma transação). */
export async function pushSyncChanges(userId: number, deviceId: string, changes: SyncPushChange[]): Promise<{ results: SyncPushResult[]; serverVersion: number }> {
  const safeDeviceId = normalizeSyncDeviceId(deviceId)
  return withTransaction(async (tx) => {
    await tx.run(
      `INSERT INTO sync_devices (owner_id, device_id, last_seen_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(owner_id, device_id) DO UPDATE SET last_seen_at = datetime('now')`,
      params([userId, safeDeviceId]),
    )
    const maxRow = await tx.get<{ v: number }>(`SELECT COALESCE(MAX(version), 0) AS v FROM sync_records WHERE owner_id = ?`, params([userId]))
    let nextVersion = Number(maxRow?.v || 0)
    const results: SyncPushResult[] = []

    for (const change of changes) {
      const existing = await tx.get<{ version: number; deleted: number; data_json: string | null; updated_at: string }>(
        `SELECT version, deleted, data_json, updated_at FROM sync_records WHERE owner_id = ? AND collection = ? AND record_id = ?`,
        params([userId, change.collection, change.recordId]),
      )
      if (existing && Number(existing.version) > change.baseVersion) {
        results.push({
          collection: change.collection,
          recordId: change.recordId,
          status: 'conflict',
          version: Number(existing.version),
          record: {
            collection: change.collection,
            recordId: change.recordId,
            data: existing.deleted ? null : parseJson(existing.data_json, null),
            deleted: Boolean(existing.deleted),
            version: Number(existing.version),
            updatedAt: existing.updated_at,
          },
        })
        continue
      }

      nextVersion = Math.max(nextVersion, existing ? Number(existing.version) : 0) + 1
      await tx.run(
        `INSERT INTO sync_records (owner_id, collection, record_id, data_json, version, deleted, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(owner_id, collection, record_id) DO UPDATE SET
           data_json = excluded.data_json,
           version = excluded.version,
           deleted = excluded.deleted,
           updated_at = datetime('now')`,
        params([userId, change.collection, change.recordId, change.deleted ? null : JSON.stringify(change.data), nextVersion, change.deleted ? 1 : 0]),
      )
      // Mantém as tabelas relacionais existentes (dashboard, IA, plano) em sincronia com o banco local.
      await mirrorSyncChange(tx, userId, change)
      results.push({ collection: change.collection, recordId: change.recordId, status: 'applied', version: nextVersion })
    }
    return { results, serverVersion: nextVersion }
  })
}

/** Devolve alterações com version > since em ordem crescente de versão (paginado). */
export async function pullSyncChanges(userId: number, sinceRaw: unknown, limitRaw: unknown): Promise<SyncPullResponse> {
  const since = Number(sinceRaw ?? 0)
  if (!Number.isInteger(since) || since < 0) throw new Error('Cursor since inválido.')
  let limit = Number(limitRaw ?? 200)
  if (!Number.isInteger(limit) || limit <= 0) limit = 200
  limit = Math.min(limit, MAX_PULL_LIMIT)
  const rows = (await queryAll(
    `SELECT collection, record_id, data_json, version, deleted, updated_at
     FROM sync_records
     WHERE owner_id = ? AND version > ?
     ORDER BY version ASC
     LIMIT ?`,
    userId,
    since,
    limit + 1,
  )) as any[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const records: SyncRecord[] = page.map((r) => ({
    collection: r.collection,
    recordId: r.record_id,
    data: r.deleted ? null : parseJson(r.data_json, null),
    deleted: Boolean(r.deleted),
    version: Number(r.version),
    updatedAt: r.updated_at,
  }))
  const cursor = records.length ? records[records.length - 1].version : since
  return { records, cursor, hasMore }
}
