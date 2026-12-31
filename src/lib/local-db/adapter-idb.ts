import type { LocalAdapter, LocalRecord, OutboxEntry } from './types'

const DB_NAME = 'nutrix_local'
const DB_VERSION = 1

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('Erro no IndexedDB'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('Transação IndexedDB falhou'))
    tx.onabort = () => reject(tx.error || new Error('Transação IndexedDB abortada'))
  })
}

/**
 * Adaptador IndexedDB (persistente no navegador e no WebView do app Android/iOS).
 * O armazenamento pertence ao aparelho do usuário — escala com o dispositivo, não com o servidor.
 */
export class IndexedDbLocalAdapter implements LocalAdapter {
  private db: IDBDatabase | null = null

  async init(): Promise<void> {
    if (this.db) return
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB não está disponível neste ambiente.')
    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('records')) {
          const store = db.createObjectStore('records', { keyPath: 'key' })
          store.createIndex('collection', 'collection', { unique: false })
          store.createIndex('dirty', 'dirty', { unique: false })
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const store = db.createObjectStore('outbox', { keyPath: 'id' })
          store.createIndex('nextAttemptAt', 'nextAttemptAt', { unique: false })
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error || new Error('Não foi possível abrir o banco local.'))
    })
  }

  private database(): IDBDatabase {
    if (!this.db) throw new Error('Banco local não inicializado.')
    return this.db
  }

  private key(collection: string, id: string) {
    return `${collection}:${id}`
  }

  async getRecord(collection: string, id: string): Promise<LocalRecord | undefined> {
    const db = this.database()
    const tx = db.transaction('records', 'readonly')
    const raw = await reqToPromise(tx.objectStore('records').get(this.key(collection, id)))
    if (!raw) return undefined
    const { key: _key, ...record } = raw as LocalRecord & { key: string }
    return record
  }

  async putRecord(record: LocalRecord): Promise<void> {
    const db = this.database()
    const tx = db.transaction('records', 'readwrite')
    tx.objectStore('records').put({ ...record, key: this.key(record.collection, record.id) })
    await txDone(tx)
  }

  async deleteRecord(collection: string, id: string): Promise<void> {
    const db = this.database()
    const tx = db.transaction('records', 'readwrite')
    tx.objectStore('records').delete(this.key(collection, id))
    await txDone(tx)
  }

  async listRecords(collection?: string): Promise<LocalRecord[]> {
    const db = this.database()
    const tx = db.transaction('records', 'readonly')
    const store = tx.objectStore('records')
    const raw = (collection ? await reqToPromise(store.index('collection').getAll(collection)) : await reqToPromise(store.getAll())) as Array<
      LocalRecord & { key: string }
    >
    return raw.map(({ key: _key, ...record }) => record)
  }

  async getOutbox(id: string): Promise<OutboxEntry | undefined> {
    const db = this.database()
    const tx = db.transaction('outbox', 'readonly')
    return (await reqToPromise(tx.objectStore('outbox').get(id))) as OutboxEntry | undefined
  }

  async putOutbox(entry: OutboxEntry): Promise<void> {
    const db = this.database()
    const tx = db.transaction('outbox', 'readwrite')
    tx.objectStore('outbox').put(entry)
    await txDone(tx)
  }

  async deleteOutbox(id: string): Promise<void> {
    const db = this.database()
    const tx = db.transaction('outbox', 'readwrite')
    tx.objectStore('outbox').delete(id)
    await txDone(tx)
  }

  async listOutbox(): Promise<OutboxEntry[]> {
    const db = this.database()
    const tx = db.transaction('outbox', 'readonly')
    return (await reqToPromise(tx.objectStore('outbox').getAll())) as OutboxEntry[]
  }

  async getMeta<T = any>(key: string): Promise<T | undefined> {
    const db = this.database()
    const tx = db.transaction('meta', 'readonly')
    const raw = (await reqToPromise(tx.objectStore('meta').get(key))) as { key: string; value: T } | undefined
    return raw?.value
  }

  async setMeta(key: string, value: any): Promise<void> {
    const db = this.database()
    const tx = db.transaction('meta', 'readwrite')
    tx.objectStore('meta').put({ key, value })
    await txDone(tx)
  }

  async clearAll(): Promise<void> {
    const db = this.database()
    const tx = db.transaction(['records', 'outbox', 'meta'], 'readwrite')
    tx.objectStore('records').clear()
    tx.objectStore('outbox').clear()
    tx.objectStore('meta').clear()
    await txDone(tx)
  }
}

export function createIndexedDbAdapter(): IndexedDbLocalAdapter {
  return new IndexedDbLocalAdapter()
}
