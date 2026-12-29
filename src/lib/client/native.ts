'use client'

/**
 * Pontes nativas do app Android (Capacitor). Fora do app (navegador/PWA) as funções
 * indicam modo web e o scanner usa a câmera do navegador como antes.
 */

/** True quando o código roda dentro do aplicativo Android/iOS (Capacitor), não no navegador. */
export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as any).Capacitor
  return Boolean(cap?.isNativePlatform?.())
}

/** Abre a câmera nativa do celular e devolve a foto como data URL (ou null se o usuário cancelar). */
export async function takeNativePhoto(): Promise<string | null> {
  const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera')
  try {
    const photo = await Camera.getPhoto({
      source: CameraSource.Camera,
      resultType: CameraResultType.DataUrl,
      quality: 85,
      width: 1600,
      correctOrientation: true,
      saveToGallery: false,
      allowEditing: false,
    })
    return photo.dataUrl || null
  } catch (err: any) {
    if (/cancel/i.test(String(err?.message || err))) return null
    throw err
  }
}

/** Abre a galeria nativa (seletor de fotos do sistema) e devolve as imagens como data URLs. */
export async function pickNativePhotos(limit = 4): Promise<string[]> {
  const { Camera } = await import('@capacitor/camera')
  const res = await Camera.pickImages({
    quality: 85,
    width: 1600,
    limit: Math.max(1, Math.min(limit, 10)),
    correctOrientation: true,
  })
  const out: string[] = []
  for (const p of res.photos || []) {
    const webPath = (p as any).webPath || (p as any).path
    if (!webPath) continue
    const blob = await (await fetch(webPath)).blob()
    out.push(await blobToDataUrl(blob))
  }
  return out
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result || ''))
    fr.onerror = () => reject(new Error('Falha ao ler a imagem selecionada.'))
    fr.readAsDataURL(blob)
  })
}
