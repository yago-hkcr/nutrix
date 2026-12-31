export * from './types'
export * from './engine'
export * from './adapter-memory'
export * from './adapter-idb'
export * from './transport-fetch'

import { LocalFirstDb } from './engine'
import { createIndexedDbAdapter } from './adapter-idb'
import { createFetchSyncTransport } from './transport-fetch'

/**
 * Cria o banco local no navegador/WebView com IndexedDB + transporte /api/sync.
 * Deve ser chamado apenas no cliente (após o mount), nunca durante o SSR.
 */
export async function createBrowserLocalDb(options?: { baseUrl?: string; transport?: boolean }): Promise<LocalFirstDb> {
  if (typeof window === 'undefined') throw new Error('O banco local IndexedDB só pode ser aberto no navegador/app.')
  const db = new LocalFirstDb({
    adapter: createIndexedDbAdapter(),
    transport: options?.transport === false ? undefined : createFetchSyncTransport(options?.baseUrl || ''),
  })
  await db.init()
  return db
}
