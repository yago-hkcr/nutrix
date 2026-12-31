import type {
  LocalAdapter,
  LocalRecord,
  OutboxEntry,
  SyncChange,
  SyncPullResponse,
  SyncPushResponse,
  SyncPushResult,
  SyncRecord,
  SyncSummary,
  SyncTransport,
} from './types'

const COLLECTION_RE = /^[a-z][a-z0-9_]{1,47}$/
const RECORD_ID_RE = /^-?[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/
const PUSH_BATCH_SIZE = 100
const PULL_PAGE_SIZE = 500
const MAX_PULL_PAGES = 100

function randomId(): string {
  const c = (globalThis as any).crypto
  if (c && typeof c.randomUUID === 'function') return `dev-${c.randomUUID()}`
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`
}

function keyOf(collection: string, id: string) {
  return `${collection}:${id}`
}

function assertKey(collection: string, id: string) {
  if (!COLLECTION_RE.test(collection)) throw new Error(`Coleção inválida: ${collection || '(vazia)'}.`)
  if (!RECORD_ID_RE.test(id)) throw new Error(`ID inválido para ${collection}: use letras, números, ., _, : ou - (até 120 caracteres).`)
}

export interface LocalFirstDbOptions {
  adapter: LocalAdapter
  transport?: SyncTransport
  deviceId?: string
  now?: () => number
}

export interface LocalSnapshot {
  format: 'nutrix-local-snapshot'
  version: 1
  exportedAt: string
  records: Array<{ collection: string; id: string; data: any }>
}

/**
 * Banco local-first transacional do ponto de vista da aplicação:
 *  - escrita local imediata (funciona offline);
 *  - outbox com retry exponencial;
 *  - sincronização incremental com versionamento e detecção de conflitos;
 *  - resolução explícita de conflito (servidor vence ou edição local vence).
 */
export class LocalFirstDb {
  private adapter: LocalAdapter
  private transport?: SyncTransport
  private deviceId: string | null
  private now: () => number
  private cursor = 0
  private initPromise: Promise<void> | null = null

  constructor(options: LocalFirstDbOptions) {
    this.adapter = options.adapter
    this.transport = options.transport
    this.deviceId = options.deviceId || null
    this.now = options.now || (() => Date.now())
  }

  async init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = (async () => {
        await this.adapter.init()
        let deviceId = this.deviceId || (await this.adapter.getMeta<string>('deviceId'))
        if (!deviceId) {
          deviceId = randomId()
          await this.adapter.setMeta('deviceId', deviceId)
        }
        this.deviceId = deviceId
        const cursor = Number(await this.adapter.getMeta<number>('syncCursor'))
        this.cursor = Number.isFinite(cursor) && cursor > 0 ? cursor : 0
      })().catch((err) => {
        this.initPromise = null
        throw err
      })
    }
    return this.initPromise
  }

  getDeviceId(): string {
    if (!this.deviceId) throw new Error('Banco local não inicializado.')
    return this.deviceId
  }

  getCursor(): number {
    return this.cursor
  }

  /** Cria ou atualiza um documento localmente e, por padrão, enfileira a alteração para sincronização. */
  async put<T = any>(collection: string, id: string, data: T, options?: { sync?: boolean }): Promise<LocalRecord<T>> {
    await this.init()
    assertKey(collection, id)
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Os dados de um registro local devem ser um objeto JSON.')
    const existing = await this.adapter.getRecord(collection, id)
    const sync = options?.sync !== false
    const version = existing?.conflict?.version ?? existing?.version ?? 0
    const baseVersion = existing?.conflict ? existing.conflict.version : existing?.dirty ? existing.baseVersion : existing?.version ?? 0
    const nowTs = this.now()
    const updatedAt = existing && existing.updatedAt >= nowTs ? existing.updatedAt + 1 : nowTs
    const record: LocalRecord<T> = {
      collection,
      id,
      data,
      version,
      baseVersion,
      updatedAt,
      deleted: false,
      dirty: sync,
      conflict: null,
    }
    await this.adapter.putRecord(record)
    if (sync) await this.enqueue(collection, id, 'upsert', data, baseVersion, updatedAt)
    else if (existing?.dirty) await this.adapter.deleteOutbox(keyOf(collection, id))
    return record
  }

  /** Metadados locais (deviceId, usuário ativo, cursores, marcadores de hidratação). */
  async getMeta<T = any>(key: string): Promise<T | undefined> {
    await this.init()
    return this.adapter.getMeta<T>(key)
  }

  async setMeta(key: string, value: any): Promise<void> {
    await this.init()
    await this.adapter.setMeta(key, value)
  }

  /** Marca um documento como excluído (tombstone local + outbox). */
  async delete(collection: string, id: string): Promise<LocalRecord> {
    await this.init()
    assertKey(collection, id)
    const existing = await this.adapter.getRecord(collection, id)
    const version = existing?.conflict?.version ?? existing?.version ?? 0
    const baseVersion = existing?.conflict ? existing.conflict.version : existing?.dirty ? existing.baseVersion : existing?.version ?? 0
    const nowTs = this.now()
    const updatedAt = existing && existing.updatedAt >= nowTs ? existing.updatedAt + 1 : nowTs
    const record: LocalRecord = {
      collection,
      id,
      data: null,
      version,
      baseVersion,
      updatedAt,
      deleted: true,
      dirty: true,
      conflict: null,
    }
    await this.adapter.putRecord(record)
    await this.enqueue(collection, id, 'delete', null, baseVersion, updatedAt)
    return record
  }

  async get<T = any>(collection: string, id: string): Promise<LocalRecord<T> | undefined> {
    await this.init()
    assertKey(collection, id)
    return (await this.adapter.getRecord(collection, id)) as LocalRecord<T> | undefined
  }

  async getData<T = any>(collection: string, id: string): Promise<T | null> {
    const rec = await this.get<T>(collection, id)
    return rec && !rec.deleted ? rec.data : null
  }

  /** Lista registros não excluídos (inclui os que têm conflito pendente com a versão local). */
  async list<T = any>(collection: string): Promise<LocalRecord<T>[]> {
    await this.init()
    assertKey(collection, 'valid-id')
    const rows = (await this.adapter.listRecords(collection)) as LocalRecord<T>[]
    return rows.filter((r) => !r.deleted).sort((a, b) => a.updatedAt - b.updatedAt || a.id.localeCompare(b.id))
  }

  async pending(): Promise<OutboxEntry[]> {
    await this.init()
    return this.adapter.listOutbox()
  }

  async conflicts(): Promise<LocalRecord[]> {
    await this.init()
    return (await this.adapter.listRecords()).filter((r) => r.conflict !== null)
  }

  private async enqueue(collection: string, id: string, op: 'upsert' | 'delete', data: any, baseVersion: number, clientUpdatedAt: number): Promise<void> {
    const entry: OutboxEntry = {
      id: keyOf(collection, id),
      collection,
      recordId: id,
      op,
      data,
      baseVersion,
      clientUpdatedAt,
      attempts: 0,
      nextAttemptAt: 0,
      lastError: null,
    }
    await this.adapter.putOutbox(entry)
  }

  private async markError(entry: OutboxEntry, err: unknown): Promise<void> {
    const message = err instanceof Error ? err.message : String(err)
    entry.attempts += 1
    entry.lastError = message.slice(0, 300)
    const backoff = Math.min(5 * 60_000, 1000 * 2 ** Math.min(entry.attempts, 8))
    entry.nextAttemptAt = this.now() + backoff
    await this.adapter.putOutbox(entry)
  }

  private async applyApplied(entry: OutboxEntry, serverVersion: number | undefined): Promise<void> {
    const record = await this.adapter.getRecord(entry.collection, entry.recordId)
    if (!record) {
      await this.adapter.deleteOutbox(entry.id)
      return
    }
    const version = serverVersion ?? record.version
    const currentOutbox = await this.adapter.getOutbox(entry.id)
    if (record.dirty && currentOutbox && currentOutbox.clientUpdatedAt === entry.clientUpdatedAt) {
      record.version = version
      record.baseVersion = version
      record.dirty = false
      record.conflict = null
      await this.adapter.putRecord(record)
      await this.adapter.deleteOutbox(entry.id)
      return
    }
    if (record.dirty && currentOutbox) {
      // O usuário editou de novo enquanto o envio estava em andamento: preserva a edição nova.
      record.version = version
      record.baseVersion = version
      await this.adapter.putRecord(record)
      currentOutbox.baseVersion = version
      await this.adapter.putOutbox(currentOutbox)
      return
    }
    record.version = version
    record.baseVersion = version
    record.dirty = false
    await this.adapter.putRecord(record)
    await this.adapter.deleteOutbox(entry.id)
  }

  private async applyConflict(entry: OutboxEntry, result: SyncPushResult): Promise<void> {
    const record = await this.adapter.getRecord(entry.collection, entry.recordId)
    if (!record) {
      await this.adapter.deleteOutbox(entry.id)
      return
    }
    const serverVersion = result.version ?? result.record?.version ?? record.version
    if (record.dirty) {
      const server = result.record
      if (!record.conflict || serverVersion >= record.conflict.version) {
        record.conflict = {
          data: server ? (server.deleted ? null : server.data) : null,
          version: serverVersion,
          deleted: server?.deleted ?? false,
        }
      }
      record.version = Math.max(record.version, serverVersion)
      await this.adapter.putRecord(record)
      await this.adapter.deleteOutbox(entry.id)
      return
    }
    const server = result.record
    await this.adapter.putRecord({
      ...record,
      data: server?.deleted ? null : server?.data ?? null,
      deleted: server?.deleted ?? false,
      version: serverVersion,
      baseVersion: serverVersion,
      updatedAt: server?.updatedAt ? Date.parse(server.updatedAt) || this.now() : this.now(),
      dirty: false,
      conflict: null,
    })
    await this.adapter.deleteOutbox(entry.id)
  }

  private async applyServerRecord(change: SyncRecord): Promise<'applied' | 'conflict' | 'ignored'> {
    const local = await this.adapter.getRecord(change.collection, change.recordId)
    if (local?.dirty) {
      if (change.version > local.version) {
        if (!local.conflict || change.version >= local.conflict.version) {
          local.conflict = { data: change.deleted ? null : change.data, version: change.version, deleted: change.deleted }
        }
        local.version = change.version
        await this.adapter.putRecord(local)
        return 'conflict'
      }
      return 'ignored'
    }
    if (!local || change.version > local.version) {
      await this.adapter.putRecord({
        collection: change.collection,
        id: change.recordId,
        data: change.deleted ? null : change.data,
        version: change.version,
        baseVersion: change.version,
        updatedAt: Date.parse(change.updatedAt) || this.now(),
        deleted: change.deleted,
        dirty: false,
        conflict: null,
      })
      return 'applied'
    }
    return 'ignored'
  }

  /** Envia até 100 alterações pendentes por lote (retry com backoff em falha de rede). */
  async push(): Promise<SyncSummary> {
    await this.init()
    const summary: SyncSummary = { pushed: 0, applied: 0, conflicts: 0, errors: 0, pulled: 0, remaining: 0, cursor: this.cursor }
    if (!this.transport) return summary
    const all = await this.adapter.listOutbox()
    const batch = all.filter((e) => e.nextAttemptAt <= this.now()).slice(0, PUSH_BATCH_SIZE)
    if (!batch.length) {
      summary.remaining = all.length
      return summary
    }
    summary.pushed = batch.length
    const payload = {
      deviceId: this.getDeviceId(),
      changes: batch.map<SyncChange>((e) => ({
        collection: e.collection,
        recordId: e.recordId,
        data: e.op === 'delete' ? null : e.data,
        deleted: e.op === 'delete',
        baseVersion: e.baseVersion,
        clientUpdatedAt: e.clientUpdatedAt,
      })),
    }
    let response: SyncPushResponse
    try {
      response = await this.transport.push(payload)
    } catch (err) {
      for (const entry of batch) await this.markError(entry, err)
      summary.errors = batch.length
      summary.remaining = (await this.adapter.listOutbox()).length
      return summary
    }
    const byKey = new Map<string, SyncPushResult>()
    for (const r of response.results || []) byKey.set(keyOf(r.collection, r.recordId), r)
    for (const entry of batch) {
      const result = byKey.get(entry.id)
      if (!result) {
        await this.markError(entry, new Error('Resposta do servidor sem resultado para este registro.'))
        summary.errors += 1
        continue
      }
      if (result.status === 'applied') {
        await this.applyApplied(entry, result.version)
        summary.applied += 1
      } else if (result.status === 'conflict') {
        await this.applyConflict(entry, result)
        summary.conflicts += 1
      } else {
        await this.markError(entry, new Error(result.message || 'Falha ao aplicar alteração.'))
        summary.errors += 1
      }
    }
    summary.remaining = (await this.adapter.listOutbox()).length
    return summary
  }

  /** Baixa todas as páginas de alterações desde o cursor local. */
  async pull(): Promise<SyncSummary> {
    await this.init()
    const summary: SyncSummary = { pushed: 0, applied: 0, conflicts: 0, errors: 0, pulled: 0, remaining: 0, cursor: this.cursor }
    if (!this.transport) return summary
    let hasMore = true
    let pages = 0
    while (hasMore && pages < MAX_PULL_PAGES) {
      const res: SyncPullResponse = await this.transport.pull(this.cursor, PULL_PAGE_SIZE)
      for (const change of res.records || []) {
        const outcome = await this.applyServerRecord(change)
        if (outcome === 'applied') {
          summary.pulled += 1
          summary.applied += 1
        } else if (outcome === 'conflict') {
          summary.conflicts += 1
        }
      }
      const nextCursor = Number(res.cursor) || this.cursor
      const advanced = nextCursor > this.cursor
      if (advanced) {
        this.cursor = nextCursor
        await this.adapter.setMeta('syncCursor', this.cursor)
      }
      summary.cursor = this.cursor
      hasMore = Boolean(res.hasMore) && advanced && (res.records?.length || 0) > 0
      pages += 1
    }
    summary.remaining = (await this.adapter.listOutbox()).length
    return summary
  }

  /** Sincronização completa: drena até 10 lotes de pendências e depois baixa alterações de outros dispositivos. */
  async sync(): Promise<SyncSummary> {
    let pushed = 0
    let applied = 0
    let conflicts = 0
    let errors = 0
    for (let batch = 0; batch < 10; batch++) {
      const p = await this.push()
      pushed += p.pushed
      applied += p.applied
      conflicts += p.conflicts
      errors += p.errors
      if (p.pushed === 0 || p.remaining === 0 || p.errors > 0) break
    }
    const pull = await this.pull()
    return {
      pushed,
      applied: applied + pull.applied,
      conflicts: conflicts + pull.conflicts,
      errors,
      pulled: pull.pulled,
      remaining: pull.remaining,
      cursor: pull.cursor,
    }
  }

  /**
   * Resolve um conflito:
   *  - 'server': descarta a edição local e aceita a versão do servidor;
   *  - 'local': mantém a edição local e reenvia por cima da versão do servidor.
   */
  async resolveConflict(collection: string, id: string, strategy: 'server' | 'local'): Promise<LocalRecord | null> {
    await this.init()
    assertKey(collection, id)
    const record = await this.adapter.getRecord(collection, id)
    if (!record || !record.conflict) return null
    const conflict = record.conflict
    if (strategy === 'server') {
      const updated: LocalRecord = {
        ...record,
        data: conflict.deleted ? null : conflict.data,
        deleted: conflict.deleted,
        version: conflict.version,
        baseVersion: conflict.version,
        updatedAt: this.now(),
        dirty: false,
        conflict: null,
      }
      await this.adapter.putRecord(updated)
      await this.adapter.deleteOutbox(keyOf(collection, id))
      return updated
    }
    const updated: LocalRecord = {
      ...record,
      version: conflict.version,
      baseVersion: conflict.version,
      conflict: null,
      dirty: true,
      updatedAt: this.now(),
    }
    await this.adapter.putRecord(updated)
    await this.enqueue(collection, id, updated.deleted ? 'delete' : 'upsert', updated.data, conflict.version, updated.updatedAt)
    return updated
  }

  /** Exporta um snapshot JSON dos dados locais (backup portátil pertencente ao usuário). */
  async exportSnapshot(): Promise<LocalSnapshot> {
    await this.init()
    const rows = (await this.adapter.listRecords()).filter((r) => !r.deleted)
    return {
      format: 'nutrix-local-snapshot',
      version: 1,
      exportedAt: new Date(this.now()).toISOString(),
      records: rows.map((r) => ({ collection: r.collection, id: r.id, data: r.data })),
    }
  }

  /** Importa um snapshot local. `markDirty` enfileira os registros para envio ao servidor. */
  async importSnapshot(snapshot: LocalSnapshot, options?: { markDirty?: boolean }): Promise<{ imported: number; skipped: number }> {
    await this.init()
    if (!snapshot || snapshot.format !== 'nutrix-local-snapshot' || snapshot.version !== 1 || !Array.isArray(snapshot.records)) {
      throw new Error('Snapshot local inválido ou de versão não suportada.')
    }
    let imported = 0
    let skipped = 0
    const markDirty = options?.markDirty === true
    for (const item of snapshot.records) {
      try {
        assertKey(String(item.collection), String(item.id))
        if (!item.data || typeof item.data !== 'object' || Array.isArray(item.data)) {
          skipped += 1
          continue
        }
        const existing = await this.adapter.getRecord(item.collection, item.id)
        const baseVersion = existing?.version ?? 0
        const record: LocalRecord = {
          collection: item.collection,
          id: item.id,
          data: item.data,
          version: baseVersion,
          baseVersion,
          updatedAt: this.now(),
          deleted: false,
          dirty: markDirty,
          conflict: null,
        }
        await this.adapter.putRecord(record)
        if (markDirty) await this.enqueue(item.collection, item.id, 'upsert', item.data, baseVersion, record.updatedAt)
        imported += 1
      } catch {
        skipped += 1
      }
    }
    return { imported, skipped }
  }
}
