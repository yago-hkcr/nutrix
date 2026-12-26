export class IntegrationError extends Error {
  status: number
  code: string
  retryAfterSec?: number
  constructor(message: string, status: number, code: string, retryAfterSec?: number) {
    super(message)
    this.name = 'IntegrationError'
    this.status = status
    this.code = code
    this.retryAfterSec = retryAfterSec
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Fetch com timeout e retry exponencial com backoff em falhas transitórias (429, 502, 503, 504, rede).
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
  maxRetries = 2,
): Promise<Response> {
  const timeoutMs = init.timeoutMs ?? 12000
  let lastErr: unknown = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const { timeoutMs: _t, ...rest } = init
      void _t
      const res = await fetch(url, { ...rest, signal: controller.signal, cache: 'no-store' })
      clearTimeout(timer)

      if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
        if (attempt < maxRetries) {
          const retryAfter = Number(res.headers.get('retry-after') || '0')
          const backoff = retryAfter > 0 ? Math.min(retryAfter * 1000, 8000) : Math.pow(2, attempt) * 1000 + 300
          await sleep(backoff)
          continue
        }
      }
      return res
    } catch (err) {
      clearTimeout(timer)
      lastErr = err
      if (attempt < maxRetries) {
        await sleep(Math.pow(2, attempt) * 800 + 200)
        continue
      }
    }
  }

  const isAbort = lastErr instanceof Error && lastErr.name === 'AbortError'
  throw new IntegrationError(
    isAbort ? 'A API externa demorou para responder (tempo esgotado). Tente novamente.' : 'Falha de conexão com a API externa. Verifique a internet.',
    504,
    isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_NETWORK_ERROR',
  )
}
