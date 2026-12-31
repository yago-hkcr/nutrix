/**
 * NUTRIX Local-First DB — contratos do banco local e do protocolo de sincronização.
 * O dado principal vive no aparelho (IndexedDB no WebView/PWA; memória nos testes).
 */

export interface LocalRecord<T = any> {
  collection: string
  id: string
  data: T | null
  /** Última versão conhecida do servidor. */
  version: number
  /** Versão do servidor em que a edição local pendente foi baseada. */
  baseVersion: number
  /** Timestamp local (ms) da última edição. */
  updatedAt: number
  deleted: boolean
  dirty: boolean
  conflict: { data: T | null; version: number; deleted: boolean } | null
}

export interface OutboxEntry {
  id: string
  collection: string
  recordId: string
  op: 'upsert' | 'delete'
  data: any
  baseVersion: number
  clientUpdatedAt: number
  attempts: number
  nextAttemptAt: number
  lastError: string | null
}

export interface SyncChange {
  collection: string
  recordId: string
  data: any
  deleted: boolean
  baseVersion: number
  clientUpdatedAt: number
}

export interface SyncRecord {
  collection: string
  recordId: string
  data: any
  deleted: boolean
  version: number
  updatedAt: string
}

export interface SyncPushRequest {
  deviceId: string
  changes: SyncChange[]
}

export interface SyncPushResult {
  collection: string
  recordId: string
  status: 'applied' | 'conflict' | 'error'
  version?: number
  record?: SyncRecord
  message?: string
}

export interface SyncPushResponse {
  results: SyncPushResult[]
  serverVersion?: number
}

export interface SyncPullResponse {
  records: SyncRecord[]
  cursor: number
  hasMore: boolean
}

export interface SyncTransport {
  push(payload: SyncPushRequest): Promise<SyncPushResponse>
  pull(since: number, limit: number): Promise<SyncPullResponse>
}

export interface SyncSummary {
  pushed: number
  applied: number
  conflicts: number
  errors: number
  pulled: number
  remaining: number
  cursor: number
}

export interface LocalAdapter {
  init(): Promise<void>
  getRecord(collection: string, id: string): Promise<LocalRecord | undefined>
  putRecord(record: LocalRecord): Promise<void>
  deleteRecord(collection: string, id: string): Promise<void>
  listRecords(collection?: string): Promise<LocalRecord[]>
  getOutbox(id: string): Promise<OutboxEntry | undefined>
  putOutbox(entry: OutboxEntry): Promise<void>
  deleteOutbox(id: string): Promise<void>
  listOutbox(): Promise<OutboxEntry[]>
  getMeta<T = any>(key: string): Promise<T | undefined>
  setMeta(key: string, value: any): Promise<void>
  clearAll(): Promise<void>
}
