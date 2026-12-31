export class ApiClientError extends Error {
  status: number
  code: string
  data: any
  constructor(message: string, status: number, code: string, data: any) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
    this.data = data
  }
}

export async function apiFetch<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  // Diário e hidratação são atendidos pelo banco local-first (IndexedDB) quando há usuário ativo.
  if (typeof window !== 'undefined') {
    try {
      const [{ getBrowserLocalDb }, { handleLocalFirstRequest, isLocalFirstUrl }] = await Promise.all([
        import('@/lib/local-db/browser'),
        import('@/lib/local-db/local-api'),
      ])
      if (isLocalFirstUrl(url)) {
        const db = await getBrowserLocalDb()
        const local = await handleLocalFirstRequest(url, options, db)
        if (local) {
          if (local.status >= 400) {
            throw new ApiClientError(local.data?.error || `Erro na requisição (HTTP ${local.status})`, local.status, local.data?.code || `HTTP_${local.status}`, local.data)
          }
          return local.data as T
        }
      }
    } catch (err) {
      if (err instanceof ApiClientError) throw err
      // IndexedDB indisponível (modo privado etc.): segue para a rede normalmente.
    }
  }

  const headers: Record<string, string> = { ...(options.headers as Record<string, string> || {}) }
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  let res: Response
  try {
    res = await fetch(url, { ...options, headers, credentials: 'same-origin' })
  } catch {
    throw new ApiClientError('Falha de conexão com o servidor. Verifique sua rede e tente novamente.', 0, 'NETWORK_ERROR', null)
  }

  const contentType = res.headers.get('content-type') || ''
  let data: any = null
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null)
  }

  if (!res.ok) {
    throw new ApiClientError(data?.error || `Erro na requisição (HTTP ${res.status})`, res.status, data?.code || `HTTP_${res.status}`, data)
  }
  // Mantém a meta local em sincronia quando o usuário recalcula metas no perfil/onboarding.
  if (url.startsWith('/api/goals') && data?.current && typeof window !== 'undefined') {
    void import('@/lib/local-db/browser')
      .then(({ getBrowserLocalDb }) => getBrowserLocalDb())
      .then(async (db) => {
        const uid = await db.getMeta<number>('activeUserId')
        if (uid) await db.put(`u${uid}_goal`, 'current', data.current, { sync: false })
      })
      .catch(() => {})
  }
  return data as T
}

export function formatNum(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

export function todayLocalStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function shiftDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function formatDateBR(dateStr: string): string {
  if (!dateStr) return ''
  const parts = dateStr.slice(0, 10).split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

/** Comprime imagem no navegador via Canvas (JPEG qualidade 0.82, máx 1280px) preservando orientação EXIF. */
export function compressImageFile(file: File, maxDim = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height)
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas 2D indisponível')
        ctx.fillStyle = '#080808'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        URL.revokeObjectURL(url)
        resolve(dataUrl)
      } catch (e) {
        URL.revokeObjectURL(url)
        reject(e)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`Não foi possível ler a imagem "${file.name}". Use JPG, PNG ou WebP válidos.`))
    }
    img.src = url
  })
}

/** Redimensiona/comprime uma imagem já em data URL (ex.: foto capturada pela câmera nativa do app). */
export function compressImageDataUrl(dataUrl: string, maxDim = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height)
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas 2D indisponível')
        ctx.fillStyle = '#080808'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      } catch (e) {
        reject(e)
      }
    }
    img.onerror = () => reject(new Error('Não foi possível processar a imagem capturada.'))
    img.src = dataUrl
  })
}

export function downloadBlob(content: string, filename: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
