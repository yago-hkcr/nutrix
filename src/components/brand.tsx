'use client'

import React, { useId } from 'react'
import { cn } from './ui'

/**
 * Marca NUTRIX — símbolo (monograma N em quadrado lima) e lockup completo.
 * Usa SVG inline para nitidez em qualquer densidade de tela.
 */
export function NutrixMark({ size = 36, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`nx-mark-${id}`} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EBFF8C" />
          <stop offset="0.52" stopColor="#D6FF3F" />
          <stop offset="1" stopColor="#B4E22A" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#nx-mark-${id})`} />
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="12.25" stroke="rgba(255,255,255,0.55)" strokeOpacity="0.55" strokeWidth="1.5" />
      <path
        d="M14.5 33.5V14.5L33.5 33.5V14.5"
        stroke="#0A0C06"
        strokeWidth="5.4"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  )
}

export function NutrixLogo({
  size = 36,
  subtitle = 'Sports Nutrition',
  className,
  compact = false,
}: {
  size?: number
  subtitle?: string | null
  className?: string
  compact?: boolean
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <NutrixMark size={size} />
      <span className="flex flex-col leading-none">
        <span className="font-display font-bold tracking-[-0.03em] text-white" style={{ fontSize: size * 0.5 }}>
          NUTRIX
        </span>
        {!compact && subtitle && (
          <span className="text-[9px] uppercase tracking-[0.24em] text-nx-dim mt-1 font-medium">{subtitle}</span>
        )}
      </span>
    </span>
  )
}
