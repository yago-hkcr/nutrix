import type { LocalAdapter, LocalRecord, OutboxEntry } from './types'

/** Adaptador em memória — usado em testes unitários e como fallback de ambientes sem IndexedDB. */
export class MemoryLocalAdapter implements LocalAdapter {
  private records = new Map<string, LocalRecord>()
  private outbox = new Map<string, OutboxEntry>()
  private meta = new Map<string, any>()

  private key(collection: string, id: string) {
    return `${collection}:${id}`
  }

  async init(): Promise<void> {}

  async getRecord(collection: string, id: string): Promise<LocalRecord | undefined> {
    const r = this.records.get(this.key(collection, id))
    return r ? { ...r, conflict: r.conflict ? { ...r.conflict } : null } : undefined
  }

  async putRecord(record: LocalRecord): Promise<void> {
    this.records.set(this.key(record.collection, record.id), { ...record, conflict: record.conflict ? { ...record.conflict } : null })
  }

  async deleteRecord(collection: string, id: string): Promise<void> {
    this.records.delete(this.key(collection, id))
  }

  async listRecords(collection?: string): Promise<LocalRecord[]> {
    const all = Array.from(this.records.values()).map((r) => ({ ...r, conflict: r.conflict ? { ...r.conflict } : null }))
    return collection ? all.filter((r) => r.collection === collection) : all
  }

  async getOutbox(id: string): Promise<OutboxEntry | undefined> {
    const e = this.outbox.get(id)
    return e ? { ...e } : undefined
  }

  async putOutbox(entry: OutboxEntry): Promise<void> {
    this.outbox.set(entry.id, { ...entry })
  }

  async deleteOutbox(id: string): Promise<void> {
    this.outbox.delete(id)
  }

  async listOutbox(): Promise<OutboxEntry[]> {
    return Array.from(this.outbox.values()).map((e) => ({ ...e }))
  }

  async getMeta<T = any>(key: string): Promise<T | undefined> {
    return this.meta.get(key) as T | undefined
  }

  async setMeta(key: string, value: any): Promise<void> {
    this.meta.set(key, value)
  }

  async clearAll(): Promise<void> {
    this.records.clear()
    this.outbox.clear()
    this.meta.clear()
  }
}
