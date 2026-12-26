import { NextResponse } from 'next/server'

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status })
}

export function jsonError(message: string, status = 400, code = 'BAD_REQUEST', extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, code, ...(extra || {}) }, { status })
}

/** Proteção CSRF: bloqueia requisições mutantes cujo Origin não corresponde ao Host. */
export function checkCsrfOrigin(req: Request): NextResponse | null {
  const method = req.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null
  const origin = req.headers.get('origin')
  if (!origin) return null // clientes não-browser (curl, apps nativos) sem Origin
  const host = req.headers.get('host')
  if (!host) return null
  try {
    const originHost = new URL(origin).host
    if (originHost !== host) {
      return jsonError('Origem da requisição não autorizada (proteção CSRF).', 403, 'CSRF_ORIGIN_MISMATCH')
    }
  } catch {
    return jsonError('Cabeçalho Origin inválido.', 400, 'INVALID_ORIGIN')
  }
  return null
}

export function getClientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim().slice(0, 64)
  return (req.headers.get('x-real-ip') || 'local').slice(0, 64)
}

interface Bucket {
  hits: number[]
}
const globalForRate = globalThis as unknown as { __nutrixRate?: Map<string, Bucket> }
const buckets = globalForRate.__nutrixRate ?? new Map<string, Bucket>()
globalForRate.__nutrixRate = buckets

/** Rate limit por janela deslizante (em memória no processo do servidor). */
export function rateLimit(key: string, maxRequests: number, windowMs: number): { ok: boolean; retryAfterSec: number } {
  const now = Date.now()
  const cutoff = now - windowMs
  const b = buckets.get(key) ?? { hits: [] }
  b.hits = b.hits.filter((t) => t > cutoff)
  if (b.hits.length >= maxRequests) {
    const oldest = b.hits[0]
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) }
  }
  b.hits.push(now)
  buckets.set(key, b)
  if (buckets.size > 5000) {
    // limpeza preventiva
    for (const [k, v] of buckets) {
      if (v.hits.every((t) => t <= cutoff)) buckets.delete(k)
    }
  }
  return { ok: true, retryAfterSec: 0 }
}

export function cleanString(v: unknown, maxLen = 200): string {
  if (typeof v !== 'string') return ''
  return v.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen)
}

export function cleanStringArray(v: unknown, maxItems = 30, maxLen = 80): string[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x): x is string => typeof x === 'string')
    .map((s) => cleanString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems)
}

export function toNumberOrNull(v: unknown, min?: number, max?: number): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
  if (!Number.isFinite(n)) return null
  if (min !== undefined && n < min) return null
  if (max !== undefined && n > max) return null
  return n
}

export function isValidDateStr(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export async function readJsonBody(req: Request, maxBytes = 8_000_000): Promise<Record<string, any>> {
  const contentLength = Number(req.headers.get('content-length') || '0')
  if (contentLength > maxBytes) {
    throw new Error('PAYLOAD_TOO_LARGE')
  }
  const text = await req.text()
  if (text.length > maxBytes) throw new Error('PAYLOAD_TOO_LARGE')
  if (!text.trim()) return {}
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('INVALID_JSON')
    return parsed
  } catch {
    throw new Error('INVALID_JSON')
  }
}

export function handleRouteError(err: unknown): NextResponse {
  const msg = err instanceof Error ? err.message : String(err)
  if (msg === 'PAYLOAD_TOO_LARGE') {
    return jsonError('O tamanho do envio excede o limite permitido (máx. ~8 MB).', 413, 'PAYLOAD_TOO_LARGE')
  }
  if (msg === 'INVALID_JSON') {
    return jsonError('Corpo da requisição não é um JSON válido.', 400, 'INVALID_JSON')
  }
  console.error('[NUTRIX API Error]', msg)
  return jsonError(msg.length < 400 ? msg : 'Erro interno ao processar a requisição.', 400, 'REQUEST_FAILED')
}
