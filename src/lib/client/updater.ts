'use client'

import { registerPlugin } from '@capacitor/core'
import { isNativeApp } from './native'
import { isNewerVersion } from './version'

/**
 * Atualização automática do app Android (somente dentro do APK).
 *
 * O app consulta a Release mais recente do repositório no GitHub, compara com a versão
 * instalada (lida pelo plugin nativo `AppUpdater`) e, havendo versão nova, baixa o
 * `nutrix.apk` e abre o instalador do Android (FileProvider + ACTION_VIEW).
 * O Android exige a confirmação "Atualizar" do usuário para apps fora da Play Store.
 */

export const RELEASES_REPO = 'yago-hkcr/nutrix'
const API_LATEST = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`
const CHECK_CACHE_KEY = 'nutrix_update_check_v1'
const AUTO_UPDATE_KEY = 'nutrix_auto_update_v1'
const SNOOZE_KEY = 'nutrix_update_snooze_v1'
const INSTALLER_SHOWN_KEY = 'nutrix_update_installer_shown_v1'

const CHECK_INTERVAL_MS = 3 * 60 * 60 * 1000 // 3 horas
const INSTALLER_COOLDOWN_MS = 30 * 60 * 1000 // 30 minutos após abrir o instalador

interface NativeAppUpdaterPlugin {
  getInfo(): Promise<{ versionName: string; versionCode: number; packageName: string }>
  canRequestPackageInstalls(): Promise<{ granted: boolean }>
  openInstallPermissionSettings(): Promise<void>
  downloadAndInstall(options: { url: string }): Promise<{ path: string; size: number }>
  addListener(
    eventName: 'downloadProgress',
    fn: (data: { received: number; total: number }) => void,
  ): Promise<{ remove: () => Promise<void> | void }>
}

export interface AppUpdateResult {
  /** True quando o APK instalado tem o plugin nativo AppUpdater (versão 1.2.2 ou superior). */
  supported: boolean
  available: boolean
  current: string
  latest: string
  url: string | null
  size: number | null
  notes: string
  publishedAt: string | null
  /** 'not_supported' | 'network' | null */
  error: 'not_supported' | 'network' | null
}

let cachedPlugin: NativeAppUpdaterPlugin | null | undefined

function getUpdater(): NativeAppUpdaterPlugin | null {
  if (!isNativeApp()) return null
  if (cachedPlugin === undefined) {
    try {
      cachedPlugin = registerPlugin<NativeAppUpdaterPlugin>('AppUpdater')
    } catch {
      cachedPlugin = null
    }
  }
  return cachedPlugin
}

/** True quando o APK instalado possui o plugin nativo de atualização. */
export async function hasNativeUpdater(): Promise<boolean> {
  const up = getUpdater()
  if (!up) return false
  try {
    await up.getInfo()
    return true
  } catch {
    return false
  }
}

/**
 * Verifica se há uma versão mais nova publicada na Release do GitHub.
 * Retorna null fora do app nativo. O resultado é armazenado em cache por 3 h
 * (use `force` para ignorar o cache).
 */
export async function checkForAppUpdate(options?: { force?: boolean }): Promise<AppUpdateResult | null> {
  if (!isNativeApp()) return null
  const up = getUpdater()
  if (!up) return null

  let info: { versionName: string; versionCode: number }
  try {
    info = await up.getInfo()
  } catch {
    // APK antigo, sem o plugin nativo AppUpdater
    return {
      supported: false,
      available: false,
      current: '',
      latest: '',
      url: null,
      size: null,
      notes: '',
      publishedAt: null,
      error: 'not_supported',
    }
  }
  const current = String(info.versionName || '0.0.0')

  if (!options?.force) {
    try {
      const raw = window.localStorage.getItem(CHECK_CACHE_KEY)
      if (raw) {
        const c = JSON.parse(raw) as { at: number; current: string; result: AppUpdateResult }
        if (c && c.current === current && Date.now() - c.at < CHECK_INTERVAL_MS && c.result?.supported) {
          return c.result
        }
      }
    } catch {}
  }

  try {
    const res = await fetch(API_LATEST, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const rel: any = await res.json()
    const latest = String(rel?.tag_name || '').replace(/^v/i, '')
    const assets: any[] = Array.isArray(rel?.assets) ? rel.assets : []
    const asset = assets.find((a) => a?.name === 'nutrix.apk') || assets[0] || null
    const result: AppUpdateResult = {
      supported: true,
      available: Boolean(latest && asset?.browser_download_url) && isNewerVersion(latest, current),
      current,
      latest,
      url: asset?.browser_download_url || null,
      size: typeof asset?.size === 'number' ? asset.size : null,
      notes: String(rel?.body || ''),
      publishedAt: rel?.published_at || null,
      error: null,
    }
    try {
      window.localStorage.setItem(CHECK_CACHE_KEY, JSON.stringify({ at: Date.now(), current, result }))
    } catch {}
    return result
  } catch {
    return {
      supported: true,
      available: false,
      current,
      latest: '',
      url: null,
      size: null,
      notes: '',
      publishedAt: null,
      error: 'network',
    }
  }
}

/** Preferência "Atualização automática" (padrão: ligada). */
export function isAutoUpdateEnabled(): boolean {
  try {
    return window.localStorage.getItem(AUTO_UPDATE_KEY) !== '0'
  } catch {
    return true
  }
}

export function setAutoUpdateEnabled(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(AUTO_UPDATE_KEY, '1')
    else window.localStorage.setItem(AUTO_UPDATE_KEY, '0')
  } catch {}
}

/** Adia o aviso de uma versão específica (botão "Agora não"). */
export function snoozeUpdate(version: string, hours = 24): void {
  try {
    window.localStorage.setItem(SNOOZE_KEY, JSON.stringify({ version, until: Date.now() + hours * 3600 * 1000 }))
  } catch {}
}

export function isUpdateSnoozed(version: string): boolean {
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY)
    if (!raw) return false
    const s = JSON.parse(raw) as { version: string; until: number }
    return s?.version === version && Date.now() < s.until
  } catch {
    return false
  }
}

/** Marca que o instalador do Android foi aberto para esta versão (evita reabrir em loop ao voltar). */
export function markInstallerShown(version: string): void {
  try {
    window.localStorage.setItem(INSTALLER_SHOWN_KEY, JSON.stringify({ version, at: Date.now() }))
  } catch {}
}

export function isInstallerCoolingDown(version: string): boolean {
  try {
    const raw = window.localStorage.getItem(INSTALLER_SHOWN_KEY)
    if (!raw) return false
    const s = JSON.parse(raw) as { version: string; at: number }
    return s?.version === version && Date.now() - s.at < INSTALLER_COOLDOWN_MS
  } catch {
    return false
  }
}

/** True se o Android já permite ao NUTRIX instalar APKs (REQUEST_INSTALL_PACKAGES concedido). */
export async function canInstallPackages(): Promise<boolean> {
  const up = getUpdater()
  if (!up) return false
  try {
    const r = await up.canRequestPackageInstalls()
    return Boolean(r?.granted)
  } catch {
    return false
  }
}

/** Abre a tela "Instalar apps desconhecidos" do Android para o NUTRIX. */
export async function openInstallPermissionSettings(): Promise<void> {
  const up = getUpdater()
  if (!up) return
  try {
    await up.openInstallPermissionSettings()
  } catch {}
}

/**
 * Baixa o APK da URL informada e abre o instalador do Android.
 * Lança erro com `code === 'INSTALL_PERMISSION'` se o Android ainda não permitir instalar apps desconhecidos.
 */
export async function downloadAndInstallUpdate(
  url: string,
  onProgress?: (received: number, total: number) => void,
): Promise<{ path: string; size: number }> {
  const up = getUpdater()
  if (!up) throw new Error('A atualização automática está disponível somente no app Android.')

  const allowed = await up.canRequestPackageInstalls().catch(() => ({ granted: true }))
  if (allowed && allowed.granted === false) {
    const err: any = new Error('Permita "Instalar apps desconhecidos" para o NUTRIX e tente novamente.')
    err.code = 'INSTALL_PERMISSION'
    throw err
  }

  let handle: { remove: () => Promise<void> | void } | null = null
  if (onProgress) {
    try {
      handle = await up.addListener('downloadProgress', (d) => {
        onProgress(Number(d?.received || 0), Number(d?.total || 0))
      })
    } catch {}
  }
  try {
    return await up.downloadAndInstall({ url })
  } finally {
    try {
      await handle?.remove?.()
    } catch {}
  }
}
