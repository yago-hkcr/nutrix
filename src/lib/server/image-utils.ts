/**
 * Validação real de arquivos de imagem no servidor — verifica magic bytes,
 * nunca confia apenas no content-type informado pelo cliente.
 */

export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const

export function validateImageBuffer(buf: Buffer, mimeType: string, maxBytes = 4 * 1024 * 1024): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_IMAGE_MIMES.includes(mimeType as any)) {
    return { ok: false, error: `Formato de imagem não permitido (${mimeType}). Use JPEG, PNG ou WebP.` }
  }
  if (!buf || buf.length === 0) return { ok: false, error: 'Imagem vazia.' }
  if (buf.length > maxBytes) {
    return { ok: false, error: `Imagem acima do limite de ${Math.round(maxBytes / (1024 * 1024))} MB por foto.` }
  }
  let magicOk = false
  if (mimeType === 'image/jpeg') {
    magicOk = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  } else if (mimeType === 'image/png') {
    magicOk = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  } else if (mimeType === 'image/webp') {
    magicOk = buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP'
  }
  if (!magicOk) {
    return { ok: false, error: 'O arquivo enviado não é uma imagem válida do formato informado (assinatura binária inválida).' }
  }
  return { ok: true }
}

export function parseDataUrl(dataUrl: string): { mimeType: string; base64: string; buffer: Buffer } {
  if (typeof dataUrl !== 'string') throw new Error('Formato de imagem inválido.')
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/)
  if (match) {
    const mimeType = match[1]
    const base64 = match[2].replace(/\s+/g, '')
    return { mimeType, base64, buffer: Buffer.from(base64, 'base64') }
  }
  // Base64 puro (assume JPEG)
  if (/^[A-Za-z0-9+/=\s]+$/.test(dataUrl) && dataUrl.length > 100) {
    const clean = dataUrl.replace(/\s+/g, '')
    return { mimeType: 'image/jpeg', base64: clean, buffer: Buffer.from(clean, 'base64') }
  }
  throw new Error('Imagem deve ser enviada como data URL válido (data:image/jpeg;base64,...).')
}
