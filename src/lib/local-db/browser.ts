'use client'

import { LocalFirstDb } from './engine'
import { createIndexedDbAdapter } from './adapter-idb'
import { createFetchSyncTransport } from './transport-fetch'

let dbPromise: Promise<LocalFirstDb> | null = null

/** Singleton do banco local no navegador/WebView (IndexedDB + transporte /api/sync). */
export function getBrowserLocalDb(): Promise<LocalFirstDb> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Banco local disponível apenas no cliente.'))
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = new LocalFirstDb({
        adapter: createIndexedDbAdapter(),
        transport: createFetchSyncTransport(''),
      })
      await db.init()
      return db
    })().catch((err) => {
      dbPromise = null
      throw err
    })
  }
  return dbPromise
}
