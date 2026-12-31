'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Cloud, CloudOff, RefreshCw } from 'lucide-react'
import { getBrowserLocalDb } from '@/lib/local-db/browser'
import { hydrateLocalFromServer } from '@/lib/local-db/sync-client'

/**
 * Indicador discreto de sincronização do banco local-first.
 * Inicializa/hidrata o IndexedDB do usuário, mostra pendências/conflitos e sincroniza
 * ao voltar a conexão ou após alterações locais (evento nutrix:local-change).
 */
export function LocalSyncBadge({ userId }: { userId: number }) {
  const [online, setOnline] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [pending, setPending] = useState(0)
  const [conflicts, setConflicts] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncingRef = useRef(false)

  const refreshCounts = useCallback(async () => {
    try {
      const db = await getBrowserLocalDb()
      setPending((await db.pending()).length)
      setConflicts((await db.conflicts()).length)
    } catch {}
  }, [])

  const syncNow = useCallback(async () => {
    if (syncingRef.current) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOnline(false)
      await refreshCounts()
      return
    }
    syncingRef.current = true
    setSyncing(true)
    setError(null)
    try {
      const db = await getBrowserLocalDb()
      await db.sync()
      await refreshCounts()
    } catch (e: any) {
      setError(e?.message || 'Falha de sincronização')
      await refreshCounts()
    } finally {
      syncingRef.current = false
      setSyncing(false)
    }
  }, [refreshCounts])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const db = await getBrowserLocalDb()
        // Hidrata primeiro (com o usuário ainda não ativo no roteador local); só depois ativa.
        try {
          await hydrateLocalFromServer(db, userId)
        } catch {
          // Sem rede na primeira abertura: o banco local continua disponível e hidrata depois.
        }
        await db.setMeta('activeUserId', userId)
        if (!alive) return
        await refreshCounts()
        if (navigator.onLine) void syncNow()
      } catch {
        // IndexedDB indisponível: o app segue usando a rede normalmente.
      }
    })()
    const onOnline = () => {
      setOnline(true)
      void syncNow()
    }
    const onOffline = () => setOnline(false)
    const onLocalChange = () => {
      void refreshCounts()
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        if (navigator.onLine) void syncNow()
        else void refreshCounts()
      }, 700)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('nutrix:local-change', onLocalChange as EventListener)
    return () => {
      alive = false
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('nutrix:local-change', onLocalChange as EventListener)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [userId, refreshCounts, syncNow])

  const label = syncing
    ? 'Sincronizando…'
    : !online
      ? pending > 0
        ? `Offline · ${pending} pendente${pending > 1 ? 's' : ''}`
        : 'Offline'
      : conflicts > 0
        ? `${conflicts} conflito${conflicts > 1 ? 's' : ''}`
        : pending > 0
          ? `${pending} pendente${pending > 1 ? 's' : ''}`
          : 'Sincronizado'

  const Icon = !online ? CloudOff : syncing ? RefreshCw : Cloud
  const tone = !online || conflicts > 0 ? 'text-[#f5b942] border-[#f5b942]/25' : pending > 0 ? 'text-white border-white/15' : 'text-nx-muted border-white/[0.08]'

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      disabled={syncing}
      title={error ? `Última sincronização falhou: ${error}` : 'Banco local-first: clique para sincronizar agora'}
      aria-label={`Banco local: ${label}. Clique para sincronizar.`}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border bg-white/[0.03] text-[11px] font-medium transition-colors hover:border-white/20 disabled:opacity-70 ${tone}`}
    >
      <Icon className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
      <span className="hidden sm:inline whitespace-nowrap">{label}</span>
      {pending > 0 && <span className="sm:hidden font-mono-num">{pending}</span>}
    </button>
  )
}
