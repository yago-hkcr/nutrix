'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle, Info, X, AlertTriangle, Loader2 } from 'lucide-react'

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

export function Card({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cn('nx-card', onClick && 'cursor-pointer transition-colors duration-200 hover:border-[#2e2e33] hover:bg-[#111114]', className)}>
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
    primary: 'bg-[#d4ff3f] text-[#080808] font-semibold hover:bg-[#c2ec2c] shadow-[0_0_0_1px_rgba(212,255,63,0.15)]',
    secondary: 'bg-[#18181b] text-white border border-nx-border hover:bg-[#222227] hover:border-[#35353b]',
    outline: 'bg-transparent text-white border border-[#303036] hover:border-white/40 hover:bg-white/[0.03]',
    ghost: 'bg-transparent text-nx-muted hover:text-white hover:bg-white/[0.05]',
    danger: 'bg-[#f25555]/10 text-[#f25555] border border-[#f25555]/25 hover:bg-[#f25555]/20',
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
        'inline-flex items-center justify-center font-medium transition-all duration-200 active:scale-[0.985] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap select-none',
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

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn('nx-input min-h-[90px] resize-y', className)} />
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn('nx-input appearance-none bg-[#121214]', className)}>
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
    neutral: 'bg-white/[0.04] text-nx-muted border-white/[0.08]',
    accent: 'bg-[#d4ff3f]/10 text-[#d4ff3f] border-[#d4ff3f]/25',
    ok: 'bg-[#4ade80]/10 text-[#4ade80] border-[#4ade80]/25',
    warn: 'bg-[#f5b942]/10 text-[#f5b942] border-[#f5b942]/25',
    danger: 'bg-[#f25555]/10 text-[#f25555] border-[#f25555]/25',
    info: 'bg-[#60a5fa]/10 text-[#60a5fa] border-[#60a5fa]/25',
  }
  return <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border leading-5', tones[tone], className)}>{children}</span>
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

export function ProgressBar({ value, max, color = '#d4ff3f', className }: { value: number; max: number; color?: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div className={cn('w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden', className)}>
      <div className="h-full rounded-full transition-all duration-500 ease-out" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  )
}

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
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={cn(
          'w-full bg-[#0f0f11] border border-[#28282c] rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] max-h-[92dvh] flex flex-col animate-slide-up',
          wide ? 'max-w-3xl' : 'max-w-lg',
        )}
      >
        <div className="flex items-start justify-between px-5 sm:px-6 pt-5 pb-4 border-b border-nx-border shrink-0">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
            {subtitle && <p className="text-xs text-nx-muted mt-1">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-nx-muted hover:text-white hover:bg-white/5 transition-colors" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6">{children}</div>
      </div>
    </div>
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
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 border border-dashed border-nx-border rounded-card bg-white/[0.01]">
      <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-nx-border flex items-center justify-center mb-4">
        <Icon className="w-6 h-6 text-nx-muted" />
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
    <Card className="p-4 sm:p-5 relative overflow-hidden group">
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[11px] uppercase tracking-[0.12em] text-nx-muted font-medium">{label}</span>
        {Icon && <Icon className={cn('w-4 h-4', accent ? 'text-[#d4ff3f]' : 'text-[#686870]')} />}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className={cn('font-mono-num text-2xl sm:text-[28px] font-semibold tracking-tight leading-none', accent ? 'text-[#d4ff3f]' : 'text-white')}>
          {value}
        </span>
        {unit && <span className="text-xs text-nx-muted font-medium">{unit}</span>}
      </div>
      {sub && <div className="mt-2.5 text-xs text-nx-muted">{sub}</div>}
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
            className={cn(
              'pointer-events-auto flex items-start gap-3 p-4 rounded-xl border shadow-2xl backdrop-blur-md animate-slide-up bg-[#131316]/95',
              t.type === 'success' && 'border-[#d4ff3f]/30',
              t.type === 'error' && 'border-[#f25555]/40',
              t.type === 'info' && 'border-[#60a5fa]/30',
            )}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-[#d4ff3f] shrink-0 mt-0.5" />
            ) : t.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-[#f25555] shrink-0 mt-0.5" />
            ) : (
              <Info className="w-5 h-5 text-[#60a5fa] shrink-0 mt-0.5" />
            )}
            <p className="text-xs sm:text-sm text-white leading-relaxed flex-1">{t.message}</p>
            <button onClick={() => remove(t.id)} className="text-nx-dim hover:text-white transition-colors">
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
            'flex items-start gap-3 p-3.5 rounded-xl border text-xs leading-relaxed',
            w.severity === 'critical' ? 'bg-[#f25555]/[0.06] border-[#f25555]/30 text-[#ffd4d4]' : w.severity === 'warning' ? 'bg-[#f5b942]/[0.06] border-[#f5b942]/25 text-[#f7dfae]' : 'bg-white/[0.03] border-nx-border text-nx-muted',
          )}
        >
          {w.severity === 'critical' || w.severity === 'warning' ? (
            <AlertTriangle className={cn('w-4 h-4 shrink-0 mt-0.5', w.severity === 'critical' ? 'text-[#f25555]' : 'text-[#f5b942]')} />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#60a5fa]" />
          )}
          <div>
            <p className={cn('font-semibold mb-0.5', w.severity === 'critical' ? 'text-[#f25555]' : w.severity === 'warning' ? 'text-[#f5b942]' : 'text-white')}>{w.title}</p>
            <p>{w.message}</p>
          </div>
        </div>
      ))}
    </div>
  )
}
