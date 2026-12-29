'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bell, BellRing, Camera, CheckCircle2, Loader2, Settings, ShieldCheck, XCircle } from 'lucide-react'
import { Badge, Button, Card, useToast } from '@/components/ui'
import {
  checkNativePermissions,
  disableNativeReminders,
  enableNativeReminders,
  getNativeAppVersion,
  getRemindersPreference,
  isNativeApp,
  onNativeResume,
  openNativeAppSettings,
  requestNativeCameraPermission,
  requestNativeNotificationPermission,
  type NativePermState,
  type NativePermissionsStatus,
} from '@/lib/client/native'

function statusMeta(state: NativePermState): { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' } {
  switch (state) {
    case 'granted':
      return { label: 'Concedida', tone: 'ok' }
    case 'denied':
      return { label: 'Negada', tone: 'bad' }
    case 'prompt':
    case 'prompt-with-rationale':
      return { label: 'Não solicitada', tone: 'warn' }
    case 'limited':
      return { label: 'Limitada', tone: 'warn' }
    default:
      return { label: 'Verificando…', tone: 'neutral' }
  }
}

function StatusPill({ state }: { state: NativePermState }) {
  const m = statusMeta(state)
  const cls =
    m.tone === 'ok'
      ? 'bg-[#4ade80]/10 text-[#7ef0a6] border-[#4ade80]/30'
      : m.tone === 'bad'
        ? 'bg-[#f25555]/10 text-[#ff9b9b] border-[#f25555]/30'
        : m.tone === 'warn'
          ? 'bg-[#f5b942]/10 text-[#f7c76a] border-[#f5b942]/30'
          : 'bg-white/[0.04] text-nx-muted border-nx-border'
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${cls}`}>
      {m.tone === 'ok' ? <CheckCircle2 className="w-3.5 h-3.5" /> : m.tone === 'bad' ? <XCircle className="w-3.5 h-3.5" /> : <Loader2 className={`w-3.5 h-3.5 ${m.tone === 'neutral' ? 'animate-spin' : ''}`} />}
      {m.label}
    </span>
  )
}

/**
 * Cartão de permissões do app Android (câmera, notificações e lembretes diários).
 * Só aparece dentro do aplicativo nativo (Capacitor); no navegador/PWA as permissões
 * são controladas pelo próprio navegador.
 */
export function AppPermissions() {
  const { toast } = useToast()
  const [native, setNative] = useState(false)
  const [status, setStatus] = useState<NativePermissionsStatus>({ camera: 'unknown', notifications: 'unknown' })
  const [remindersOn, setRemindersOn] = useState(false)
  const [busy, setBusy] = useState<'camera' | 'notifications' | 'reminders' | null>(null)
  const [appVersion, setAppVersion] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const s = await checkNativePermissions()
    setStatus(s)
    setRemindersOn(getRemindersPreference())
  }, [])

  useEffect(() => {
    if (!isNativeApp()) return
    setNative(true)
    refresh()
    getNativeAppVersion().then(setAppVersion)
    let dispose: (() => void) | undefined
    onNativeResume(() => refresh()).then((d) => (dispose = d))
    return () => dispose?.()
  }, [refresh])

  if (!native) return null

  async function allowCamera() {
    setBusy('camera')
    try {
      const res = await requestNativeCameraPermission()
      setStatus((s) => ({ ...s, camera: res }))
      if (res === 'granted') toast('Permissão de câmera concedida.', 'success')
      else toast('Permissão de câmera não concedida. Ative "Câmera" nos ajustes do app.', 'info')
    } finally {
      setBusy(null)
    }
  }

  async function allowNotifications() {
    setBusy('notifications')
    try {
      const res = await requestNativeNotificationPermission()
      setStatus((s) => ({ ...s, notifications: res }))
      if (res === 'granted') toast('Notificações habilitadas.', 'success')
      else toast('Notificações não habilitadas. Ative em Ajustes → Notificações do app.', 'info')
    } finally {
      setBusy(null)
    }
  }

  async function toggleReminders() {
    setBusy('reminders')
    try {
      if (remindersOn) {
        await disableNativeReminders()
        setRemindersOn(false)
        toast('Lembretes diários desativados.', 'info')
        return
      }
      const ok = await enableNativeReminders()
      const s = await checkNativePermissions()
      setStatus(s)
      if (ok) {
        setRemindersOn(true)
        toast('Lembretes diários ativados: café, almoço, lanche, jantar e fechamento do dia.', 'success')
      } else {
        toast('Para ativar os lembretes, permita as notificações do NUTRIX.', 'info')
      }
    } catch (err: any) {
      toast(err?.message || 'Não foi possível configurar os lembretes.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const cam = statusMeta(status.camera)
  const notif = statusMeta(status.notifications)

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#d4ff3f]" /> Permissões do aplicativo
          </h3>
          <p className="text-xs text-nx-muted mt-1">Habilite os recursos nativos do NUTRIX no seu celular. Você pode alterar tudo depois nos ajustes do Android.</p>
        </div>
        <Badge tone="accent">{appVersion ? `App Android v${appVersion}` : 'App Android'}</Badge>
      </div>

      {/* Câmera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.02] border border-nx-border">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-[#d4ff3f]/10 border border-[#d4ff3f]/25 flex items-center justify-center">
            <Camera className="w-5 h-5 text-[#d4ff3f]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-white">Câmera</span>
              <StatusPill state={status.camera} />
            </div>
            <p className="text-xs text-nx-muted mt-1 leading-relaxed">Usada no Scanner IA para fotografar refeições e no leitor de código de barras.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {status.camera !== 'granted' && (
            <Button size="sm" variant="primary" loading={busy === 'camera'} onClick={allowCamera}>
              Permitir câmera
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => openNativeAppSettings('app')}>
            <Settings className="w-3.5 h-3.5" /> Ajustes
          </Button>
        </div>
      </div>

      {/* Notificações */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.02] border border-nx-border">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-[#5ea9ff]/10 border border-[#5ea9ff]/25 flex items-center justify-center">
            <Bell className="w-5 h-5 text-[#5ea9ff]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-white">Notificações</span>
              <StatusPill state={status.notifications} />
            </div>
            <p className="text-xs text-nx-muted mt-1 leading-relaxed">Necessárias para os lembretes diários de refeições, hidratação e fechamento do dia.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {status.notifications !== 'granted' && (
            <Button size="sm" variant="primary" loading={busy === 'notifications'} onClick={allowNotifications}>
              Permitir notificações
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => openNativeAppSettings('notifications')}>
            <Settings className="w-3.5 h-3.5" /> Ajustes
          </Button>
        </div>
      </div>

      {/* Lembretes diários */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.02] border border-nx-border">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-[#f5b942]/10 border border-[#f5b942]/25 flex items-center justify-center">
            <BellRing className="w-5 h-5 text-[#f5b942]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-white">Lembretes diários</span>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${remindersOn ? 'bg-[#4ade80]/10 text-[#7ef0a6] border-[#4ade80]/30' : 'bg-white/[0.04] text-nx-muted border-nx-border'}`}>
                {remindersOn ? 'Ativados' : 'Desativados'}
              </span>
            </div>
            <p className="text-xs text-nx-muted mt-1 leading-relaxed">Avisos locais às 08h (café), 12h (almoço), 16h (lanche/água), 19h (jantar) e 21h (fechamento do dia). Funcionam sem internet.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Button size="sm" variant={remindersOn ? 'secondary' : 'primary'} loading={busy === 'reminders'} onClick={toggleReminders}>
            {remindersOn ? 'Desativar lembretes' : 'Ativar lembretes'}
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
        <p className="text-[11px] text-nx-dim leading-relaxed">
          {status.camera === 'denied' || status.notifications === 'denied'
            ? 'Se o Android não mostrar mais o pedido de permissão, abra os ajustes do app e ative manualmente em "Permissões".'
            : 'As permissões ficam em Ajustes do Android → Apps → NUTRIX → Permissões.'}
        </p>
        <Button size="sm" variant="ghost" onClick={() => openNativeAppSettings('app')}>
          <Settings className="w-3.5 h-3.5" /> Abrir configurações do app
        </Button>
      </div>
    </Card>
  )
}
