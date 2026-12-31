import { describe, expect, it } from 'vitest'
import { LocalFirstDb } from '../src/lib/local-db/engine'
import { MemoryLocalAdapter } from '../src/lib/local-db/adapter-memory'
import type { SyncPullResponse, SyncPushRequest, SyncPushResponse, SyncRecord, SyncTransport } from '../src/lib/local-db/types'

class FakeSyncServer implements SyncTransport {
  records = new Map<string, SyncRecord>()
  version = 0
  failNextPush = false

  private key(collection: string, recordId: string) {
    return `${collection}:${recordId}`
  }

  async push(payload: SyncPushRequest): Promise<SyncPushResponse> {
    if (this.failNextPush) {
      this.failNextPush = false
      throw new Error('rede indisponível')
    }
    const results: SyncPushResponse['results'] = []
    for (const c of payload.changes) {
      const key = this.key(c.collection, c.recordId)
      const existing = this.records.get(key)
      if (existing && existing.version > c.baseVersion) {
        results.push({ collection: c.collection, recordId: c.recordId, status: 'conflict', version: existing.version, record: existing })
        continue
      }
      this.version += 1
      const record: SyncRecord = {
        collection: c.collection,
        recordId: c.recordId,
        data: c.deleted ? null : c.data,
        deleted: c.deleted,
        version: this.version,
        updatedAt: new Date(1_700_000_000_000 + this.version * 1000).toISOString(),
      }
      this.records.set(key, record)
      results.push({ collection: c.collection, recordId: c.recordId, status: 'applied', version: record.version })
    }
    return { results, serverVersion: this.version }
  }

  async pull(since: number, limit: number): Promise<SyncPullResponse> {
    const all = Array.from(this.records.values())
      .filter((r) => r.version > since)
      .sort((a, b) => a.version - b.version)
    const page = all.slice(0, limit)
    return { records: page, cursor: page.length ? page[page.length - 1].version : since, hasMore: all.length > limit }
  }

  seed(collection: string, recordId: string, data: any) {
    this.version += 1
    this.records.set(this.key(collection, recordId), {
      collection,
      recordId,
      data,
      deleted: false,
      version: this.version,
      updatedAt: new Date(1_700_000_000_000 + this.version * 1000).toISOString(),
    })
  }
}

function makeDb(server: FakeSyncServer, deviceId = 'dev-test-0001') {
  let now = 10_000
  const db = new LocalFirstDb({ adapter: new MemoryLocalAdapter(), transport: server, deviceId, now: () => now })
  return { db, advance: (ms: number) => (now += ms) }
}

describe('banco local-first — operação offline', () => {
  it('salva, lista, atualiza e exclui localmente sem rede, mantendo a outbox', async () => {
    const server = new FakeSyncServer()
    const { db } = makeDb(server)
    await db.put('food_diary', 'meal-1', { label: 'Almoço', date: '2026-12-30' })
    await db.put('food_diary', 'meal-2', { label: 'Jantar', date: '2026-12-30' })
    expect((await db.list('food_diary')).map((r) => r.id)).toEqual(['meal-1', 'meal-2'])
    expect(await db.getData('food_diary', 'meal-1')).toEqual({ label: 'Almoço', date: '2026-12-30' })

    await db.put('food_diary', 'meal-1', { label: 'Almoço atualizado', date: '2026-12-30' })
    expect(await db.pending()).toHaveLength(2)
    expect((await db.getData<any>('food_diary', 'meal-1')).label).toBe('Almoço atualizado')

    await db.delete('food_diary', 'meal-2')
    expect((await db.list('food_diary')).map((r) => r.id)).toEqual(['meal-1'])
    expect((await db.get('food_diary', 'meal-2'))?.deleted).toBe(true)
    expect(server.records.size).toBe(0)
  })

  it('rejeita coleção ou ID inválidos e dados não-objeto', async () => {
    const { db } = makeDb(new FakeSyncServer())
    await expect(db.put('Food-Diary', 'x', { a: 1 })).rejects.toThrow(/Coleção inválida/)
    await expect(db.put('food_diary', 'id com espaço', { a: 1 })).rejects.toThrow(/ID inválido/)
    await expect(db.put('food_diary', 'ok-id', null as any)).rejects.toThrow(/objeto JSON/)
  })
})

describe('banco local-first — sincronização e conflitos', () => {
  it('envia a outbox, limpa pendências e avança o cursor no pull', async () => {
    const server = new FakeSyncServer()
    const { db } = makeDb(server)
    await db.put('food_diary', 'meal-1', { label: 'Café' })
    const result = await db.sync()
    expect(result.pushed).toBe(1)
    expect(result.errors).toBe(0)
    expect(result.conflicts).toBe(0)
    expect(result.cursor).toBeGreaterThan(0)
    expect(await db.pending()).toHaveLength(0)
    expect((await db.get('food_diary', 'meal-1'))?.dirty).toBe(false)
    expect(server.records.get('food_diary:meal-1')?.data).toEqual({ label: 'Café' })
  })

  it('coalesce edições offline do mesmo registro em uma única entrada de outbox', async () => {
    const server = new FakeSyncServer()
    const { db } = makeDb(server)
    await db.put('food_diary', 'meal-1', { label: 'v1' })
    await db.put('food_diary', 'meal-1', { label: 'v2' })
    await db.put('food_diary', 'meal-1', { label: 'v3' })
    const pending = await db.pending()
    expect(pending).toHaveLength(1)
    expect(pending[0].data).toEqual({ label: 'v3' })
    expect(pending[0].baseVersion).toBe(0)
  })

  it('detecta conflito entre dispositivos, preserva a edição local e permite resolver pelo servidor', async () => {
    const server = new FakeSyncServer()
    const a = makeDb(server, 'dev-device-aaaa')
    const b = makeDb(server, 'dev-device-bbbb')

    await a.db.put('food_diary', 'meal-1', { label: 'Servidor' })
    await a.db.sync()

    await b.db.put('food_diary', 'meal-1', { label: 'Local B' })
    const push = await b.db.push()
    expect(push.conflicts).toBe(1)
    expect(push.applied).toBe(0)
    expect((await b.db.getData<any>('food_diary', 'meal-1')).label).toBe('Local B')
    const conflict = await b.db.conflicts()
    expect(conflict).toHaveLength(1)
    expect((conflict[0].conflict as any).data).toEqual({ label: 'Servidor' })

    const resolved = await b.db.resolveConflict('food_diary', 'meal-1', 'server')
    expect((resolved?.data as any).label).toBe('Servidor')
    expect(resolved?.dirty).toBe(false)
    expect(await b.db.pending()).toHaveLength(0)
  })

  it('resolver pelo cliente mantém a edição local e a reenvia com a versão correta', async () => {
    const server = new FakeSyncServer()
    const a = makeDb(server, 'dev-device-aaaa')
    const b = makeDb(server, 'dev-device-bbbb')
    await a.db.put('food_diary', 'meal-1', { label: 'Servidor' })
    await a.db.sync()
    await b.db.put('food_diary', 'meal-1', { label: 'Local B' })
    await b.db.push()
    const resolved = await b.db.resolveConflict('food_diary', 'meal-1', 'local')
    expect(resolved?.dirty).toBe(true)
    expect(resolved?.baseVersion).toBe(1)
    const retry = await b.db.push()
    expect(retry.applied).toBe(1)
    expect((server.records.get('food_diary:meal-1')?.data as any).label).toBe('Local B')
  })

  it('pull aplica alterações remotas e tombstones sem sobrescrever edição local pendente', async () => {
    const server = new FakeSyncServer()
    const a = makeDb(server, 'dev-device-aaaa')
    const b = makeDb(server, 'dev-device-bbbb')
    await a.db.put('food_diary', 'meal-1', { label: 'Remoto' })
    await a.db.sync()
    const pulled = await b.db.pull()
    expect(pulled.pulled).toBe(1)
    expect((await b.db.getData<any>('food_diary', 'meal-1')).label).toBe('Remoto')

    await b.db.put('food_diary', 'meal-1', { label: 'Edição local' })
    await a.db.delete('food_diary', 'meal-1')
    await a.db.sync()
    const secondPull = await b.db.pull()
    expect(secondPull.conflicts).toBe(1)
    expect((await b.db.getData<any>('food_diary', 'meal-1')).label).toBe('Edição local')
    expect((await b.db.get('food_diary', 'meal-1'))?.conflict?.deleted).toBe(true)
  })

  it('aplica backoff e mantém a outbox quando o envio falha por rede', async () => {
    const server = new FakeSyncServer()
    server.failNextPush = true
    const { db, advance } = makeDb(server)
    await db.put('food_diary', 'meal-1', { label: 'Offline' })
    const first = await db.push()
    expect(first.errors).toBe(1)
    expect(first.remaining).toBe(1)
    const pending = await db.pending()
    expect(pending[0].attempts).toBe(1)
    expect(pending[0].nextAttemptAt).toBeGreaterThan(10_000)

    const immediate = await db.push()
    expect(immediate.pushed).toBe(0)
    advance(3000)
    const later = await db.push()
    expect(later.applied).toBe(1)
    expect(await db.pending()).toHaveLength(0)
  })

  it('exporta e importa snapshot local', async () => {
    const server = new FakeSyncServer()
    const source = makeDb(server, 'dev-device-aaaa')
    await source.db.put('food_diary', 'meal-1', { label: 'Backup' })
    const snapshot = await source.db.exportSnapshot()
    expect(snapshot.format).toBe('nutrix-local-snapshot')
    expect(snapshot.records).toHaveLength(1)

    const target = makeDb(server, 'dev-device-bbbb')
    const imported = await target.db.importSnapshot(snapshot)
    expect(imported.imported).toBe(1)
    expect((await target.db.getData<any>('food_diary', 'meal-1')).label).toBe('Backup')
    expect(await target.db.pending()).toHaveLength(0)
  })
})
