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

// ============================================================================
// Permissões nativas (câmera, notificações), ajustes do sistema e lembretes
// ============================================================================

export type NativePermState = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' | 'limited' | 'unknown'

export interface NativePermissionsStatus {
  camera: NativePermState
  notifications: NativePermState
}

function normalizePerm(v: unknown): NativePermState {
  const s = String(v || '').toLowerCase()
  if (['granted', 'denied', 'prompt', 'prompt-with-rationale', 'limited'].includes(s)) return s as NativePermState
  return 'unknown'
}

/** Lê o estado atual das permissões de câmera e notificações (somente no app nativo). */
export async function checkNativePermissions(): Promise<NativePermissionsStatus> {
  const out: NativePermissionsStatus = { camera: 'unknown', notifications: 'unknown' }
  if (!isNativeApp()) return out
  try {
    const { Camera } = await import('@capacitor/camera')
    const p = await Camera.checkPermissions()
    out.camera = normalizePerm((p as any).camera)
  } catch {}
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const p = await LocalNotifications.checkPermissions()
    out.notifications = normalizePerm((p as any).display)
  } catch {}
  return out
}

/** Solicita a permissão de câmera ao sistema (abre o diálogo nativo do Android). */
export async function requestNativeCameraPermission(): Promise<NativePermState> {
  if (!isNativeApp()) return 'unknown'
  try {
    const { Camera } = await import('@capacitor/camera')
    const p = await Camera.requestPermissions({ permissions: ['camera'] })
    return normalizePerm((p as any).camera)
  } catch {
    return 'denied'
  }
}

/** Solicita a permissão de notificações ao sistema (Android 13+). */
export async function requestNativeNotificationPermission(): Promise<NativePermState> {
  if (!isNativeApp()) return 'unknown'
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const p = await LocalNotifications.requestPermissions()
    return normalizePerm((p as any).display)
  } catch {
    return 'denied'
  }
}

/** Abre a tela de ajustes do Android: detalhes do app (permissões) ou notificações do app. */
export async function openNativeAppSettings(section: 'app' | 'notifications' = 'app'): Promise<void> {
  if (!isNativeApp()) return
  try {
    const { NativeSettings, AndroidSettings } = await import('capacitor-native-settings')
    await NativeSettings.openAndroid({ option: section === 'notifications' ? AndroidSettings.AppNotification : AndroidSettings.ApplicationDetails })
  } catch {}
}

/** Volta ao app (o usuário pode ter mudado permissões nos ajustes do Android). */
export async function onNativeResume(cb: () => void): Promise<() => void> {
  if (!isNativeApp()) return () => {}
  try {
    const { App } = await import('@capacitor/app')
    const handle = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) cb()
    })
    return () => handle.remove()
  } catch {
    return () => {}
  }
}

export const REMINDERS_STORAGE_KEY = 'nutrix_reminders_v1'
const REMINDER_CHANNEL = 'nutrix-lembretes'
const REMINDERS: { id: number; hour: number; minute: number; title: string; body: string }[] = [
  { id: 9001, hour: 8, minute: 0, title: 'Bom dia! Registre seu café da manhã', body: 'Abra o NUTRIX e comece o dia batendo a meta de proteína.' },
  { id: 9002, hour: 12, minute: 0, title: 'Hora do almoço', body: 'Fotografe a refeição no Scanner IA e veja os macros na hora.' },
  { id: 9003, hour: 16, minute: 0, title: 'Lanche e hidratação', body: 'Beba água e registre o lanche da tarde no diário.' },
  { id: 9004, hour: 19, minute: 0, title: 'Hora do jantar', body: 'Registre o jantar para manter o diário em dia.' },
  { id: 9005, hour: 21, minute: 0, title: 'Fechamento do dia', body: 'Confira no dashboard se você bateu as metas de hoje.' },
]

export function getRemindersPreference(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(REMINDERS_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function setRemindersPreference(on: boolean) {
  try {
    if (on) window.localStorage.setItem(REMINDERS_STORAGE_KEY, '1')
    else window.localStorage.removeItem(REMINDERS_STORAGE_KEY)
  } catch {}
}

/** Agenda (ou reagenda) os lembretes diários locais de refeições/água. Retorna false se a permissão for negada. */
export async function enableNativeReminders(): Promise<boolean> {
  if (!isNativeApp()) return false
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  let perm = await LocalNotifications.checkPermissions()
  if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions()
  if (perm.display !== 'granted') return false
  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL,
      name: 'Lembretes NUTRIX',
      description: 'Lembretes de refeições, hidratação e fechamento do dia',
      importance: 4,
      visibility: 1,
      vibration: true,
    })
  } catch {}
  await LocalNotifications.cancel({ notifications: REMINDERS.map((r) => ({ id: r.id })) }).catch(() => {})
  await LocalNotifications.schedule({
    notifications: REMINDERS.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      channelId: REMINDER_CHANNEL,
      schedule: { on: { hour: r.hour, minute: r.minute }, repeats: true, allowWhileIdle: true },
      isExactNotification: false,
    })) as any,
  })
  setRemindersPreference(true)
  return true
}

/** Cancela os lembretes diários locais. */
export async function disableNativeReminders(): Promise<void> {
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      await LocalNotifications.cancel({ notifications: REMINDERS.map((r) => ({ id: r.id })) })
    } catch {}
  }
  setRemindersPreference(false)
}

/** Versão instalada do app nativo (ex.: "1.2.1"). Retorna null no navegador/PWA. */
export async function getNativeAppVersion(): Promise<string | null> {
  if (!isNativeApp()) return null
  try {
    const { App } = await import('@capacitor/app')
    const info = await App.getInfo()
    return info.version || null
  } catch {
    return null
  }
}
