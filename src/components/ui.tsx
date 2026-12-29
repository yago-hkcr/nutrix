'use client'

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, AlertCircle, Info, X, AlertTriangle, Loader2 } from 'lucide-react'

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

export function Card({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <div onClick={onClick} className={cn('nx-card', onClick && 'nx-card-interactive', className)}>
      {children}
    </div>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
export function Button({
  children,
  variant = 'secondary',
  size = 'md',
  loading = false,
  className,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-[linear-gradient(180deg,#e6ff7a_0%,#d6ff3f_55%,#c9ef35_100%)] text-[#0a0c06] font-semibold shadow-[0_1px_0_rgba(255,255,255,0.5)_inset,0_10px_26px_-10px_rgba(214,255,63,0.55)] hover:brightness-[1.05] hover:shadow-[0_1px_0_rgba(255,255,255,0.55)_inset,0_14px_32px_-10px_rgba(214,255,63,0.65)]',
    secondary:
      'bg-white/[0.055] text-white border border-white/[0.09] hover:bg-white/[0.09] hover:border-white/[0.16] shadow-[0_1px_0_rgba(255,255,255,0.05)_inset]',
    outline: 'bg-transparent text-white border border-white/[0.14] hover:border-white/30 hover:bg-white/[0.04]',
    ghost: 'bg-transparent text-nx-muted hover:text-white hover:bg-white/[0.06]',
    danger: 'bg-[#ff5c5c]/10 text-[#ff7b7b] border border-[#ff5c5c]/25 hover:bg-[#ff5c5c]/20 hover:text-[#ff9a9a]',
  }
  const sizes = {
    sm: 'text-xs px-3 py-1.5 rounded-lg gap-1.5',
    md: 'text-sm px-4 py-2.5 rounded-xl gap-2',
    lg: 'text-sm px-5 py-3 rounded-xl gap-2.5',
  }
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-200 active:scale-[0.985] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6ff3f]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060809]',
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
      {children}
    </button>
  )
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn('nx-input', className)} />
}

/**
 * Campo numérico controlado que permite apagar o valor por completo (corrige o "0 preso":
 * ao apagar "200" o campo fica vazio e aceita o próximo número normalmente).
 * Mantém um texto local durante a digitação, aceita vírgula ou ponto como separador decimal
 * e normaliza (com limites min/max) ao sair do campo. O valor externo sincroniza quando muda.
 */
export function NumberField({
  value,
  onValueChange,
  min,
  max,
  allowDecimal = true,
  emptyValue,
  className,
  onBlur,
  onFocus,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number | null | undefined
  onValueChange: (value: number) => void
  min?: number
  max?: number
  allowDecimal?: boolean
  /** Valor assumido quando o campo é deixado vazio (padrão: min ?? 0). */
  emptyValue?: number
}) {
  const fmt = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '' : String(v))
  const [text, setText] = useState(fmt(value))
  const focusedRef = useRef(false)

  useEffect(() => {
    if (focusedRef.current) return
    setText(fmt(value))
  }, [value])

  function clamp(n: number): number {
    let v = n
    if (min !== undefined && v < min) v = min
    if (max !== undefined && v > max) v = max
    return v
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    let raw = e.target.value
    raw = allowDecimal ? raw.replace(/[^\d.,]/g, '') : raw.replace(/[^\d]/g, '')
    if (allowDecimal) {
      const firstSep = raw.search(/[.,]/)
      if (firstSep >= 0) raw = raw.slice(0, firstSep + 1) + raw.slice(firstSep + 1).replace(/[.,]/g, '')
    }
    setText(raw)
    const normalized = raw.replace(',', '.')
    if (normalized === '' || normalized === '.') return
    const n = Number(normalized)
    if (Number.isFinite(n)) onValueChange(clamp(n))
  }

  function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
    focusedRef.current = false
    const normalized = text.replace(',', '.').trim()
    const fallback = emptyValue ?? min ?? 0
    const n = normalized === '' || normalized === '.' ? fallback : Number(normalized)
    const v = clamp(Number.isFinite(n) ? n : fallback)
    setText(String(v))
    if (v !== value) onValueChange(v)
    onBlur?.(e)
  }

  return (
    <input
      {...props}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={text}
      onChange={handleChange}
      onFocus={(e) => {
        focusedRef.current = true
        onFocus?.(e)
      }}
      onBlur={handleBlur}
      className={cn('nx-input', className)}
    />
  )
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn('nx-input min-h-[90px] resize-y', className)} />
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn('nx-input appearance-none bg-[#0f1316] pr-9', className)}>
      {children}
    </select>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode
  tone?: 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info'
  className?: string
}) {
  const tones = {
    neutral: 'bg-white/[0.045] text-nx-muted border-white/[0.09]',
    accent: 'bg-[#d6ff3f]/[0.09] text-[#d6ff3f] border-[#d6ff3f]/25',
    ok: 'bg-[#4ade80]/10 text-[#5ce894] border-[#4ade80]/25',
    warn: 'bg-[#f5b942]/10 text-[#f5c25e] border-[#f5b942]/25',
    danger: 'bg-[#ff5c5c]/10 text-[#ff7b7b] border-[#ff5c5c]/25',
    info: 'bg-[#5ea9ff]/10 text-[#7cb8ff] border-[#5ea9ff]/25',
  }
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border leading-5 whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  )
}

const PREP_LABELS: Record<string, string> = {
  raw: 'Cru',
  cooked: 'Cozido',
  baked: 'Assado',
  fried: 'Frito',
  processed: 'Industrializado',
  prepared: 'Preparado',
  dry: 'Seco / em pó',
  unknown: 'Preparo não informado',
}

export function PrepBadge({ state }: { state?: string | null }) {
  const s = state || 'unknown'
  const tone = s === 'raw' || s === 'dry' ? 'info' : s === 'fried' ? 'warn' : s === 'processed' ? 'neutral' : 'ok'
  return <Badge tone={tone}>{PREP_LABELS[s] || s}</Badge>
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} />
}

export function PageSkeleton() {
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-10 w-32" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-28 rounded-card" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Skeleton className="h-80 rounded-card lg:col-span-2" />
        <Skeleton className="h-80 rounded-card" />
      </div>
    </div>
  )
}

export function ProgressBar({
  value,
  max,
  color = '#d6ff3f',
  className,
  trackClassName,
}: {
  value: number
  max: number
  color?: string
  className?: string
  trackClassName?: string
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div className={cn('w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden', trackClassName, className)}>
      <div
        className="h-full rounded-full transition-all duration-700 ease-out"
        style={{ width: `${pct}%`, backgroundColor: color, boxShadow: `0 0 12px ${color}55` }}
      />
    </div>
  )
}

/** Anel de progresso SVG (usado no resumo diário do dashboard e em indicadores de meta). */
export function RingProgress({
  value,
  max,
  size = 148,
  stroke = 12,
  color = '#d6ff3f',
  track = 'rgba(255,255,255,0.08)',
  children,
  className,
}: {
  value: number
  max: number
  size?: number
  stroke?: number
  color?: string
  track?: string
  children?: React.ReactNode
  className?: string
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const offset = c - (pct / 100) * c
  return (
    <div className={cn('relative inline-flex items-center justify-center shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.16, 1, 0.3, 1)', filter: `drop-shadow(0 0 6px ${color}66)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

// Pilha global de modais: cada modal aberto ganha uma camada acima da anterior (portal no body),
// então modais aninhados (ex.: seletor de alimento aberto de dentro de "Registrar refeição")
// sempre aparecem na frente, independentemente da ordem no JSX. Esc fecha apenas o do topo.
let modalSeq = 0
const modalStack: number[] = []

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: React.ReactNode
  wide?: boolean
}) {
  const [layer, setLayer] = useState<{ id: number; z: number } | null>(null)

  useEffect(() => {
    if (!open) {
      setLayer(null)
      return
    }
    const id = ++modalSeq
    modalStack.push(id)
    setLayer({ id, z: 90 + modalStack.length })
    return () => {
      const idx = modalStack.indexOf(id)
      if (idx >= 0) modalStack.splice(idx, 1)
      setLayer(null)
    }
  }, [open])

  useEffect(() => {
    if (!open || !layer) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === layer.id) onClose()
    }
    document.addEventListener('keydown', handler)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = prev
    }
  }, [open, layer, onClose])

  if (!open || !layer || typeof document === 'undefined') return null
  return createPortal(
    <div
      className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-fade-in"
      style={{ zIndex: layer.z }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'w-full bg-[#0d1114] border border-white/[0.09] rounded-t-3xl sm:rounded-3xl shadow-[0_40px_120px_-24px_rgba(0,0,0,0.9)] max-h-[92vh] max-h-[92dvh] flex flex-col animate-slide-up sm:animate-scale-in relative overflow-hidden',
          wide ? 'max-w-3xl' : 'max-w-lg',
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#d6ff3f]/40 to-transparent" />
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="w-10 h-1 rounded-full bg-white/15" />
        </div>
        <div className="flex items-start justify-between px-5 sm:px-6 pt-4 sm:pt-5 pb-4 border-b border-white/[0.06] shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
            {subtitle && <p className="text-xs text-nx-muted mt-1">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-2 -mr-1.5 rounded-xl text-nx-muted hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain pb-[max(1.25rem,var(--nx-safe-bottom))] sm:pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 border border-dashed border-white/[0.1] rounded-2xl bg-white/[0.012]">
      <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/[0.09] flex items-center justify-center mb-4">
        <div className="absolute inset-0 rounded-2xl bg-[#d6ff3f]/10 blur-xl" />
        <Icon className="relative w-6 h-6 text-[#d6ff3f]" />
      </div>
      <h4 className="font-display text-base font-semibold text-white">{title}</h4>
      <p className="text-sm text-nx-muted mt-1.5 max-w-md leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  unit,
  sub,
  accent,
  icon: Icon,
}: {
  label: string
  value: string | number
  unit?: string
  sub?: React.ReactNode
  accent?: boolean
  icon?: React.ComponentType<{ className?: string }>
}) {
  return (
    <Card className="p-4 sm:p-5 overflow-hidden group">
      {accent && (
        <div className="pointer-events-none absolute -top-16 -right-14 w-40 h-40 rounded-full bg-[#d6ff3f]/[0.08] blur-3xl" />
      )}
      <div className="relative flex items-center justify-between mb-3">
        <span className="text-[11px] uppercase tracking-[0.14em] text-nx-muted font-semibold">{label}</span>
        {Icon && (
          <span
            className={cn(
              'w-8 h-8 rounded-xl flex items-center justify-center border transition-colors',
              accent
                ? 'bg-[#d6ff3f]/10 border-[#d6ff3f]/25 text-[#d6ff3f]'
                : 'bg-white/[0.04] border-white/[0.07] text-nx-muted group-hover:text-white',
            )}
          >
            <Icon className="w-4 h-4" />
          </span>
        )}
      </div>
      <div className="relative flex items-baseline gap-1.5 flex-wrap">
        <span
          className={cn(
            'font-mono-num text-2xl sm:text-[30px] font-semibold tracking-tight leading-none',
            accent ? 'text-[#d6ff3f]' : 'text-white',
          )}
        >
          {value}
        </span>
        {unit && <span className="text-xs text-nx-muted font-medium">{unit}</span>}
      </div>
      {sub && <div className="relative mt-3 text-xs text-nx-muted leading-relaxed">{sub}</div>}
    </Card>
  )
}

// ============================================================================
// Sistema de Toasts — feedback visual consistente de todas as operações
// ============================================================================
type ToastItem = { id: string; type: 'success' | 'error' | 'info'; message: string }
type ToastCtx = { toast: (message: string, type?: ToastItem['type']) => void }

const ToastContext = createContext<ToastCtx>({ toast: () => {} })

export function useToast() {
  return useContext(ToastContext)
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const toast = useCallback((message: string, type: ToastItem['type'] = 'success') => {
    const id = Math.random().toString(36).slice(2, 10)
    setItems((prev) => [...prev.slice(-4), { id, type, message }])
    setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== id))
    }, type === 'error' ? 6500 : 4000)
  }, [])

  const remove = (id: string) => setItems((prev) => prev.filter((t) => t.id !== id))

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-20 md:bottom-5 right-4 left-4 md:left-auto md:w-[380px] z-[100] space-y-2.5 pointer-events-none">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              'pointer-events-auto relative overflow-hidden flex items-start gap-3 p-4 pl-5 rounded-2xl border shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] animate-slide-up bg-[#111518]/95 backdrop-blur-xl',
              t.type === 'success' && 'border-[#d6ff3f]/25',
              t.type === 'error' && 'border-[#ff5c5c]/35',
              t.type === 'info' && 'border-[#5ea9ff]/30',
            )}
          >
            <span
              className={cn(
                'absolute left-0 top-0 bottom-0 w-1',
                t.type === 'success' && 'bg-[#d6ff3f]',
                t.type === 'error' && 'bg-[#ff5c5c]',
                t.type === 'info' && 'bg-[#5ea9ff]',
              )}
            />
            {t.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-[#d6ff3f] shrink-0 mt-0.5" />
            ) : t.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-[#ff5c5c] shrink-0 mt-0.5" />
            ) : (
              <Info className="w-5 h-5 text-[#5ea9ff] shrink-0 mt-0.5" />
            )}
            <p className="text-xs sm:text-sm text-white leading-relaxed flex-1">{t.message}</p>
            <button onClick={() => remove(t.id)} className="text-nx-dim hover:text-white transition-colors p-0.5" aria-label="Fechar aviso">
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function WarningBanner({ warnings }: { warnings: { code: string; severity: string; title: string; message: string }[] }) {
  if (!warnings || warnings.length === 0) return null
  return (
    <div className="space-y-2.5">
      {warnings.map((w, i) => (
        <div
          key={`${w.code}-${i}`}
          className={cn(
            'flex items-start gap-3 p-3.5 rounded-2xl border text-xs leading-relaxed',
            w.severity === 'critical'
              ? 'bg-[#ff5c5c]/[0.06] border-[#ff5c5c]/30 text-[#ffd4d4]'
              : w.severity === 'warning'
                ? 'bg-[#f5b942]/[0.06] border-[#f5b942]/25 text-[#f7dfae]'
                : 'bg-white/[0.03] border-white/[0.08] text-nx-muted',
          )}
        >
          {w.severity === 'critical' || w.severity === 'warning' ? (
            <AlertTriangle className={cn('w-4 h-4 shrink-0 mt-0.5', w.severity === 'critical' ? 'text-[#ff5c5c]' : 'text-[#f5b942]')} />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#5ea9ff]" />
          )}
          <div>
            <p className={cn('font-semibold mb-0.5', w.severity === 'critical' ? 'text-[#ff7b7b]' : w.severity === 'warning' ? 'text-[#f5c25e]' : 'text-white')}>{w.title}</p>
            <p>{w.message}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Barra de abas responsiva.
 * - Até 3 abas: no celular vira grade de colunas iguais com rótulos curtos (shortLabel) e sem corte lateral;
 *   a partir de sm volta ao formato pílula em linha única.
 * - Muitas abas (wrap): no celular quebra em linhas, cada uma com o rótulo completo.
 */
export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
  wrap = false,
  ariaLabel,
  className,
}: {
  tabs: { id: T; label: string; shortLabel?: string; icon?: React.ComponentType<{ className?: string }> }[]
  value: T
  onChange: (id: T) => void
  wrap?: boolean
  ariaLabel?: string
  className?: string
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'p-1 rounded-xl bg-[#101012] border border-nx-border max-w-full',
        wrap
          ? 'flex flex-wrap gap-1.5 w-full sm:flex-nowrap sm:w-fit sm:overflow-x-auto'
          : 'grid grid-flow-col auto-cols-fr gap-1 w-full sm:inline-flex sm:w-fit sm:overflow-x-auto',
        className,
      )}
    >
      {tabs.map((t) => {
        const Icon = t.icon
        const active = value === t.id
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-all min-w-0 py-2 text-[11px] sm:text-xs',
              wrap ? 'px-2.5 sm:px-4' : 'px-1.5 sm:px-4',
              active ? 'bg-white text-[#080808]' : 'text-nx-muted hover:text-white',
            )}
          >
            {Icon && <Icon className={cn('w-3.5 h-3.5 shrink-0', wrap && 'hidden sm:block')} />}
            {t.shortLabel ? (
              <>
                <span className="sm:hidden">{t.shortLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </>
            ) : (
              t.label
            )}
          </button>
        )
      })}
    </div>
  )
}
