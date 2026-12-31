import type { SyncPullResponse, SyncPushRequest, SyncPushResponse, SyncTransport } from './types'

export class SyncHttpError extends Error {
  status: number
  code: string
  constructor(message: string, status: number, code = 'SYNC_HTTP_ERROR') {
    super(message)
    this.name = 'SyncHttpError'
    this.status = status
    this.code = code
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || ''
  const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null
  if (!res.ok) {
    throw new SyncHttpError(data?.error || `Falha de sincronização (HTTP ${res.status}).`, res.status, data?.code || `HTTP_${res.status}`)
  }
  return data as T
}

/** Transporte HTTP para a API /api/sync (mesma origem no site e no WebView do app). */
export function createFetchSyncTransport(baseUrl = ''): SyncTransport {
  return {
    async push(payload: SyncPushRequest): Promise<SyncPushResponse> {
      const res = await fetch(`${baseUrl}/api/sync`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      return parseResponse<SyncPushResponse>(res)
    },
    async pull(since: number, limit: number): Promise<SyncPullResponse> {
      const qs = new URLSearchParams({ since: String(since), limit: String(limit) })
      const res = await fetch(`${baseUrl}/api/sync?${qs.toString()}`, {
        method: 'GET',
        credentials: 'same-origin',
      })
      return parseResponse<SyncPullResponse>(res)
    },
  }
}
