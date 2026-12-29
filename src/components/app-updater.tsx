'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpCircle, CheckCircle2, Download, Loader2, RefreshCw, ShieldAlert, Smartphone } from 'lucide-react'
import { Badge, Button, Card, Modal, useToast } from '@/components/ui'
import { getNativeAppVersion, isNativeApp, onNativeResume } from '@/lib/client/native'
import {
  canInstallPackages,
  checkForAppUpdate,
  downloadAndInstallUpdate,
  isAutoUpdateEnabled,
  isInstallerCoolingDown,
  isUpdateSnoozed,
  markInstallerShown,
  openInstallPermissionSettings,
  setAutoUpdateEnabled,
  snoozeUpdate,
  type AppUpdateResult,
} from '@/lib/client/updater'

type GatePhase = 'idle' | 'downloading' | 'installing' | 'permission' | 'error'

const RELEASES_PAGE = 'https://github.com/yago-hkcr/nutrix/releases/latest'

function formatMB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

function notesLines(notes: string): string[] {
  return String(notes || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•]\s*/, '').trim())
    .filter((l) => l.length > 0 && !/^vers[aã]o\s/i.test(l))
    .slice(0, 4)
}

function ProgressBar({ received, total }: { received: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0
  return (
    <div className="space-y-2">
      <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
        <div className="h-full rounded-full bg-[#d6ff3f] transition-[width] duration-300" style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
      <div className="flex items-center justify-between text-[11px] text-nx-muted font-mono-num">
        <span className="inline-flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d6ff3f]" /> Baixando atualização…
        </span>
        <span>
          {pct}%{total > 0 ? ` · ${formatMB(received)} de ${formatMB(total)}` : ''}
        </span>
      </div>
    </div>
  )
}

/**
 * Cartão "Atualizações do app" exibido em Perfil (somente dentro do APK Android).
 * Mostra a versão instalada, permite verificar/baixar uma nova versão e ligar/desligar a
 * atualização automática.
 */
export function AppUpdaterCard() {
  const { toast } = useToast()
  const [native, setNative] = useState(false)
  const [version, setVersion] = useState<string | null>(null)
  const [auto, setAuto] = useState(true)
  const [info, setInfo] = useState<AppUpdateResult | null>(null)
  const [phase, setPhase] = useState<GatePhase | 'checking' | 'up_to_date' | 'network' | 'unsupported'>('idle')
  const [progress, setProgress] = useState({ received: 0, total: 0 })
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef(false)

  const runCheck = useCallback(async (force: boolean) => {
    setPhase('checking')
    setError(null)
    const r = await checkForAppUpdate({ force })
    setInfo(r)
    if (!r) {
      setPhase('idle')
      return
    }
    if (!r.supported) {
      setPhase('unsupported')
      return
    }
    if (r.error === 'network') {
      setPhase('network')
      return
    }
    setPhase(r.available ? 'idle' : 'up_to_date')
  }, [])

  const startUpdate = useCallback(async (r: AppUpdateResult | null) => {
    if (!r?.url || busyRef.current) return
    busyRef.current = true
    setError(null)
    try {
      const allowed = await canInstallPackages()
      if (!allowed) {
        setPhase('permission')
        return
      }
      setPhase('downloading')
      setProgress({ received: 0, total: r.size || 0 })
      await downloadAndInstallUpdate(r.url, (received, total) => {
        setProgress((p) => ({ received, total: total > 0 ? total : p.total }))
      })
      markInstallerShown(r.latest)
      setPhase('installing')
      toast('Instalador aberto: toque em "Atualizar" para concluir.', 'info')
    } catch (e: any) {
      if (e?.code === 'INSTALL_PERMISSION') {
        setPhase('permission')
      } else {
        setError(String(e?.message || 'Não foi possível baixar a atualização agora.'))
        setPhase('error')
      }
    } finally {
      busyRef.current = false
    }
  }, [toast])

  useEffect(() => {
    if (!isNativeApp()) return
    setNative(true)
    setAuto(isAutoUpdateEnabled())
    getNativeAppVersion().then(setVersion)
    void runCheck(false)
  }, [runCheck])

  if (!native) return null

  const available = Boolean(info?.supported && info.available && info.url)
  const busy = phase === 'downloading' || phase === 'installing' || phase === 'checking'

  async function toggleAuto() {
    const next = !auto
    setAutoUpdateEnabled(next)
    setAuto(next)
    toast(next ? 'Atualização automática ativada.' : 'Atualização automática desativada.', 'info')
    if (next) await runCheck(false)
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
            <Download className="w-4 h-4 text-[#d4ff3f]" /> Atualizações do app
          </h3>
          <p className="text-xs text-nx-muted mt-1 leading-relaxed">
            Com a atualização automática ligada, o NUTRIX verifica sozinho ao abrir se há uma versão nova, baixa o APK e abre o instalador do Android — você só confirma em <strong className="text-white">Atualizar</strong>.
          </p>
        </div>
        <Badge tone="accent">{version ? `v${version}` : 'App Android'}</Badge>
      </div>

      {/* Status */}
      {phase === 'unsupported' && (
        <div className="p-4 rounded-xl bg-[#f5b942]/[0.07] border border-[#f5b942]/25 text-xs text-[#f7c76a] leading-relaxed space-y-2">
          <p className="font-semibold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" /> Este APK ainda não tem o atualizador automático
          </p>
          <p>
            A versão instalada{version ? ` (v${version})` : ''} é anterior ao recurso. Instale uma única vez o APK 1.2.2 ou mais recente pelo link abaixo; a partir dele as próximas versões serão baixadas e instaladas pelo próprio app.
          </p>
          <a href={RELEASES_PAGE} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[#d6ff3f] font-semibold underline underline-offset-2">
            Baixar o APK mais recente
          </a>
        </div>
      )}

      {phase === 'up_to_date' && (
        <div className="p-4 rounded-xl bg-[#4ade80]/[0.07] border border-[#4ade80]/25 text-xs text-[#7ef0a6] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Você está na versão mais recente{info?.current ? ` (v${info.current})` : ''}.
        </div>
      )}

      {phase === 'network' && (
        <div className="p-4 rounded-xl bg-[#f5b942]/[0.07] border border-[#f5b942]/25 text-xs text-[#f7c76a] leading-relaxed">
          Não foi possível consultar a versão mais recente agora (sem internet ou limite temporário do GitHub). Tente novamente em alguns minutos.
        </div>
      )}

      {available && phase !== 'unsupported' && (
        <div className="p-4 rounded-xl bg-[#d6ff3f]/[0.05] border border-[#d6ff3f]/20 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white flex items-center gap-2">
                <ArrowUpCircle className="w-4 h-4 text-[#d6ff3f] shrink-0" /> Nova versão v{info?.latest} disponível
              </p>
              <p className="text-[11px] text-nx-muted mt-1">
                Você está na v{info?.current}{info?.size ? ` · download de ${formatMB(info.size)}` : ''}
              </p>
            </div>
            <Badge tone="accent">Atualização</Badge>
          </div>

          {notesLines(info?.notes || '').length > 0 && (
            <ul className="text-xs text-nx-muted space-y-1 leading-relaxed">
              {notesLines(info?.notes || '').map((line, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-[#d6ff3f]">•</span>
                  <span className="min-w-0 break-anywhere">{line}</span>
                </li>
              ))}
            </ul>
          )}

          {phase === 'downloading' && <ProgressBar received={progress.received} total={progress.total} />}

          {phase === 'installing' && (
            <p className="text-xs text-[#7ef0a6] leading-relaxed">
              Instalador do Android aberto. Confirme em <strong className="text-white">Atualizar</strong> — o app será atualizado por cima, mantendo seus dados.
            </p>
          )}

          {phase === 'permission' && (
            <div className="space-y-2.5">
              <p className="text-xs text-[#f7c76a] leading-relaxed">
                Falta permitir que o NUTRIX instale atualizações: nas configurações do Android, ative <strong className="text-white">Instalar apps desconhecidos</strong> para o NUTRIX. Ao voltar, a atualização continua sozinha.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="primary" onClick={() => openInstallPermissionSettings()}>
                  Permitir instalação
                </Button>
                <Button size="sm" variant="secondary" onClick={() => startUpdate(info)}>
                  Já permiti, tentar de novo
                </Button>
              </div>
            </div>
          )}

          {phase === 'error' && (
            <p className="text-xs text-[#ffb4b4] leading-relaxed">{error || 'Falha ao baixar a atualização.'}</p>
          )}

          {(phase === 'idle' || phase === 'error') && (
            <Button variant="primary" size="md" onClick={() => startUpdate(info)}>
              <Download className="w-4 h-4" /> Atualizar para v{info?.latest}
            </Button>
          )}
        </div>
      )}

      {phase === 'error' && !available && (
        <div className="p-4 rounded-xl bg-[#f25555]/[0.07] border border-[#f25555]/25 text-xs text-[#ffb4b4] leading-relaxed">{error}</div>
      )}

      {/* Controles */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-nx-muted">Atualização automática</span>
          <button
            type="button"
            role="switch"
            aria-checked={auto}
            aria-label="Atualização automática"
            onClick={toggleAuto}
            className={`relative w-11 h-6 rounded-full transition-colors border ${auto ? 'bg-[#d6ff3f]/25 border-[#d6ff3f]/40' : 'bg-white/[0.06] border-nx-border'}`}
          >
            <span
              className={`absolute top-0.5 w-4.5 h-4.5 rounded-full transition-all ${auto ? 'left-[22px] bg-[#d6ff3f]' : 'left-0.5 bg-white/50'}`}
              style={{ width: 18, height: 18 }}
            />
          </button>
          <span className={`text-[11px] font-semibold ${auto ? 'text-[#d6ff3f]' : 'text-nx-muted'}`}>{auto ? 'Ligada' : 'Desligada'}</span>
        </div>
        <Button size="sm" variant="secondary" loading={phase === 'checking'} disabled={busy} onClick={() => runCheck(true)}>
          <RefreshCw className="w-3.5 h-3.5" /> Verificar agora
        </Button>
      </div>
    </Card>
  )
}

/**
 * Verificador automático global (montado no layout raiz; só age dentro do app Android).
 * Ao abrir o app e ao voltar para ele, consulta a Release mais recente; havendo versão nova,
 * baixa o APK e abre o instalador do Android sem o usuário precisar procurar o link.
 */
export function AutoUpdateGate() {
  const [native, setNative] = useState(false)
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<AppUpdateResult | null>(null)
  const [phase, setPhase] = useState<GatePhase>('idle')
  const [progress, setProgress] = useState({ received: 0, total: 0 })
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef(false)
  const infoRef = useRef<AppUpdateResult | null>(null)
  const phaseRef = useRef<GatePhase>('idle')
  const openRef = useRef(false)

  useEffect(() => {
    infoRef.current = info
  }, [info])
  useEffect(() => {
    phaseRef.current = phase
  }, [phase])
  useEffect(() => {
    openRef.current = open
  }, [open])

  const beginUpdate = useCallback(async (r: AppUpdateResult) => {
    if (!r.url || busyRef.current) return
    busyRef.current = true
    setError(null)
    try {
      const allowed = await canInstallPackages()
      if (!allowed) {
        setPhase('permission')
        return
      }
      setPhase('downloading')
      setProgress({ received: 0, total: r.size || 0 })
      await downloadAndInstallUpdate(r.url, (received, total) => {
        setProgress((p) => ({ received, total: total > 0 ? total : p.total }))
      })
      markInstallerShown(r.latest)
      setPhase('installing')
    } catch (e: any) {
      if (e?.code === 'INSTALL_PERMISSION') {
        setPhase('permission')
      } else {
        setError(String(e?.message || 'Não foi possível baixar a atualização.'))
        setPhase('error')
      }
    } finally {
      busyRef.current = false
    }
  }, [])

  const autoCheck = useCallback(
    async (force = false) => {
      if (!isNativeApp() || !isAutoUpdateEnabled()) return
      if (busyRef.current) return
      const r = await checkForAppUpdate({ force })
      if (!r || !r.supported || !r.available || !r.url) return
      if (isUpdateSnoozed(r.latest) || isInstallerCoolingDown(r.latest)) return
      setInfo(r)
      setOpen(true)
      void beginUpdate(r)
    },
    [beginUpdate],
  )

  useEffect(() => {
    if (!isNativeApp()) return
    setNative(true)
    void autoCheck(false)
    let dispose: (() => void) | undefined
    onNativeResume(() => {
      const currentPhase = phaseRef.current
      if (currentPhase === 'permission' && infoRef.current?.url) {
        // Voltou dos ajustes do Android: se a permissão foi concedida, retoma a atualização.
        canInstallPackages().then((ok) => {
          if (ok) void beginUpdate(infoRef.current!)
        })
        return
      }
      if (currentPhase === 'installing') {
        // Voltou do instalador (cancelou ou concluiu): fecha o aviso; o cooldown evita reabrir em loop.
        setOpen(false)
        setPhase('idle')
        return
      }
      if (!openRef.current) void autoCheck(false)
    }).then((d) => {
      dispose = d
    })
    return () => dispose?.()
  }, [autoCheck, beginUpdate])

  if (!native || !open || !info) return null

  function dismiss() {
    if (phase === 'downloading') return
    if (info && phase !== 'installing') snoozeUpdate(info.latest, 24)
    setOpen(false)
    setPhase('idle')
  }

  const lines = notesLines(info.notes)
  const pct = progress.total > 0 ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : 0

  return (
    <Modal open={open} onClose={dismiss} title="Nova versão disponível" subtitle={`v${info.latest} · você está na v${info.current}`}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#d6ff3f]/[0.06] border border-[#d6ff3f]/20">
          <Smartphone className="w-5 h-5 text-[#d6ff3f] shrink-0 mt-0.5" />
          <p className="text-xs text-nx-muted leading-relaxed">
            Atualização automática do NUTRIX: o APK é baixado agora{info.size ? ` (${formatMB(info.size)})` : ''} e o instalador do Android abre em seguida. Você só confirma em <strong className="text-white">Atualizar</strong> — seus dados e sua sessão são mantidos.
          </p>
        </div>

        {lines.length > 0 && (
          <ul className="text-xs text-nx-muted space-y-1 leading-relaxed">
            {lines.map((line, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-[#d6ff3f]">•</span>
                <span className="min-w-0 break-anywhere">{line}</span>
              </li>
            ))}
          </ul>
        )}

        {phase === 'downloading' && (
          <div className="space-y-2">
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
              <div className="h-full rounded-full bg-[#d6ff3f] transition-[width] duration-300" style={{ width: `${Math.max(4, pct)}%` }} />
            </div>
            <div className="flex items-center justify-between text-[11px] text-nx-muted font-mono-num">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d6ff3f]" /> Baixando atualização…
              </span>
              <span>
                {pct}%{progress.total > 0 ? ` · ${formatMB(progress.received)} de ${formatMB(progress.total)}` : ''}
              </span>
            </div>
          </div>
        )}

        {phase === 'installing' && (
          <div className="p-3.5 rounded-xl bg-[#4ade80]/[0.08] border border-[#4ade80]/25 text-xs text-[#7ef0a6] leading-relaxed">
            Instalador do Android aberto. Toque em <strong className="text-white">Atualizar</strong> para concluir — o app reinicia já na versão v{info.latest}.
          </div>
        )}

        {phase === 'permission' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#f5b942]/[0.08] border border-[#f5b942]/25 text-xs text-[#f7c76a] leading-relaxed">
              Para o NUTRIX instalar a atualização, ative <strong className="text-white">Instalar apps desconhecidos</strong> para ele nas configurações do Android. Ao voltar para o app, o download continua sozinho.
            </div>
            <Button variant="primary" size="md" className="w-full" onClick={() => openInstallPermissionSettings()}>
              <ShieldAlert className="w-4 h-4" /> Permitir instalação
            </Button>
          </div>
        )}

        {phase === 'error' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#f25555]/[0.08] border border-[#f25555]/25 text-xs text-[#ffb4b4] leading-relaxed">
              {error || 'Não foi possível baixar a atualização agora.'}
            </div>
            <Button variant="primary" size="md" className="w-full" onClick={() => beginUpdate(info)}>
              <RefreshCw className="w-4 h-4" /> Tentar novamente
            </Button>
          </div>
        )}

        {phase !== 'downloading' && phase !== 'installing' && (
          <button type="button" onClick={dismiss} className="w-full text-center text-xs text-nx-muted hover:text-white transition-colors py-1.5">
            Agora não (lembrar amanhã)
          </button>
        )}
      </div>
    </Modal>
  )
}
