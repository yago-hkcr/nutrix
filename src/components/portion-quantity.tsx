'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { NumberField, Skeleton, cn } from './ui'
import { buildPortionOptions, pluralizeUnit, type PortionFoodLike } from '@/lib/nutrition/portions'

function fmtNum(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '0'
  const f = 10 ** digits
  const rounded = Math.round(n * f) / f
  return rounded.toLocaleString('pt-BR', { maximumFractionDigits: digits })
}

/** Formata gramas por unidade sem casas decimais desnecessárias (25 → "25"; 7,5 → "7,5"). */
function fmtGrams(g: number): string {
  const rounded = Math.round(g * 100) / 100
  return fmtNum(rounded, Number.isInteger(rounded) ? 0 : Math.round(rounded * 10) === rounded * 10 ? 1 : 2)
}

export interface PortionSelection {
  unitLabel: string
  qty: number
  gramsPerUnit: number
}

/**
 * Campo de quantidade reutilizável em todo o app: permite informar o alimento
 * POR GRAMAS ou POR PORÇÕES CASEIRAS (colher, fatia, unidade, copo, dose...).
 * Ex.: "1 colher de sopa = 25 g" → toque em "Colher de sopa (25 g)" e digite 2 → 50 g.
 * A escolha da unidade é feita por chips (sem menu suspenso nativo), no mesmo estilo
 * dos demais seletores do app. As porções vêm do banco (food_portions) e, quando não
 * existem, são deduzidas do rótulo de porção ou de medidas típicas do alimento.
 */
export function PortionQuantity({
  food,
  portions,
  grams,
  onGramsChange,
  compact = false,
  loading = false,
  label = 'Quantidade',
  onSelectionChange,
  className,
}: {
  food: PortionFoodLike | null | undefined
  portions: { label: string; weight_g: number }[] | null | undefined
  grams: number
  onGramsChange: (grams: number) => void
  compact?: boolean
  loading?: boolean
  label?: string
  onSelectionChange?: (sel: PortionSelection | null) => void
  className?: string
}) {
  // Enquanto as porções do banco estão carregando não deduzimos opções provisórias
  // (evita a lista trocar de "colher de servir 60 g" para "colher de sopa 25 g" e resetar a escolha do usuário).
  const options = useMemo(() => (loading ? [] : buildPortionOptions(portions || [], food || {})), [loading, portions, food])
  const foodKey = `${food?.id ?? ''}|${food?.name ?? ''}`
  const [unitKey, setUnitKey] = useState('g')

  // Troca de alimento → volta para gramas; opção inexistente → volta para gramas
  useEffect(() => {
    setUnitKey('g')
  }, [foodKey])
  useEffect(() => {
    if (unitKey !== 'g' && !options.some((o) => o.key === unitKey)) setUnitKey('g')
  }, [options, unitKey])

  const active = unitKey === 'g' ? null : options.find((o) => o.key === unitKey) || null
  const qty = active && active.gramsPerUnit > 0 ? Math.round((grams / active.gramsPerUnit) * 100) / 100 : 0

  useEffect(() => {
    if (!onSelectionChange) return
    if (!active) onSelectionChange(null)
    else onSelectionChange({ unitLabel: active.unitLabel, qty, gramsPerUnit: active.gramsPerUnit })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.key, grams])

  function selectUnit(key: string) {
    if (key === unitKey) return
    setUnitKey(key)
    if (key === 'g') return
    const opt = options.find((o) => o.key === key)
    if (opt) onGramsChange(Math.round(opt.gramsPerUnit * 10) / 10)
  }

  const first = options[0]
  const estimated = active?.source === 'inferred'
  const chipBase = 'inline-flex items-center gap-1 rounded-xl border font-medium transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6ff3f]/50'
  const chipSize = compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
  const chipOn = 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f] font-semibold shadow-[0_6px_18px_-8px_rgba(214,255,63,0.55)]'
  const chipOff = 'border-nx-border text-nx-muted hover:text-white hover:border-white/20 bg-white/[0.02]'

  const chips = (
    <div role="radiogroup" aria-label="Unidade de medida (gramas ou porção)" className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        role="radio"
        aria-checked={unitKey === 'g'}
        onClick={() => selectUnit('g')}
        className={cn(chipBase, chipSize, unitKey === 'g' ? chipOn : chipOff)}
      >
        {unitKey === 'g' && <Check className="w-3.5 h-3.5" />}
        Gramas <span className="opacity-70">(g)</span>
      </button>
      {loading
        ? [1, 2, 3].map((i) => <Skeleton key={i} className={compact ? 'h-6 w-24 rounded-xl' : 'h-8 w-32 rounded-xl'} />)
        : options.map((o) => {
            const isActive = unitKey === o.key
            return (
              <button
                key={o.key}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => selectUnit(o.key)}
                title={`${o.source === 'inferred' ? 'Medida típica estimada' : 'Porção'}: 1 ${o.unitLabel.toLowerCase()} = ${fmtGrams(o.gramsPerUnit)} g`}
                className={cn(chipBase, chipSize, isActive ? chipOn : chipOff)}
              >
                {isActive && <Check className="w-3.5 h-3.5" />}
                {o.unitLabel} <span className="opacity-70">({o.source === 'inferred' ? '≈' : ''}{fmtGrams(o.gramsPerUnit)} g)</span>
              </button>
            )
          })}
    </div>
  )

  if (compact) {
    return (
      <div className={cn('flex flex-wrap items-center gap-1.5 min-w-0 w-full', className)}>
        {chips}
        <div className="flex items-center gap-1.5">
          {active ? (
            <NumberField
              key={unitKey}
              min={0.1}
              max={500}
              value={qty}
              onValueChange={(q) => onGramsChange(Math.round(q * active.gramsPerUnit * 10) / 10)}
              aria-label={`Quantidade em ${active.unitLabel}`}
              className="w-16 py-1.5 text-xs font-mono-num"
            />
          ) : (
            <NumberField
              key={unitKey}
              min={1}
              max={5000}
              value={grams}
              onValueChange={onGramsChange}
              aria-label="Quantidade em gramas"
              className="w-16 py-1.5 text-xs font-mono-num"
            />
          )}
          <span className="text-xs text-nx-muted whitespace-nowrap">
            {active ? (
              <>
                {pluralizeUnit(active.unitLabel).toLowerCase()} = <span className="text-[#d4ff3f] font-mono-num font-semibold">{fmtNum(grams, 1)} g</span>
              </>
            ) : (
              'g'
            )}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className={cn('space-y-2.5', className)}>
      <label className="nx-label">{label}</label>
      {chips}
      <div className="flex items-center gap-2">
        {active ? (
          <NumberField
            key={unitKey}
            min={0.1}
            max={500}
            value={qty}
            onValueChange={(q) => onGramsChange(Math.round(q * active.gramsPerUnit * 10) / 10)}
            aria-label={`Quantidade em ${active.unitLabel}`}
            className="w-28 shrink-0 font-mono-num"
          />
        ) : (
          <NumberField
            key={unitKey}
            min={1}
            max={5000}
            value={grams}
            onValueChange={onGramsChange}
            aria-label="Quantidade em gramas"
            className="w-28 shrink-0 font-mono-num"
          />
        )}
        <span className="text-xs text-nx-muted min-w-0 flex-1 truncate" title={active ? pluralizeUnit(active.unitLabel) : 'gramas'}>
          {active ? pluralizeUnit(active.unitLabel) : 'gramas'}
        </span>
        {active && <span className="text-sm font-mono-num font-semibold text-[#d4ff3f] shrink-0">= {fmtNum(grams, 1)} g</span>}
      </div>
      {active ? (
        <p className="text-[11px] text-nx-muted leading-relaxed">
          {estimated ? (
            <>
              <span className="text-[#f5b942] font-medium">Medida típica estimada</span> — 1 {active.unitLabel.toLowerCase()} ={' '}
              <span className="text-white font-mono-num">≈{fmtGrams(active.gramsPerUnit)} g</span> · Total:{' '}
              <span className="text-[#d4ff3f] font-mono-num font-semibold">{fmtNum(grams, 1)} g</span>
            </>
          ) : (
            <>
              1 {active.unitLabel.toLowerCase()} = <span className="text-white font-mono-num">{fmtGrams(active.gramsPerUnit)} g</span> · Total:{' '}
              <span className="text-[#d4ff3f] font-mono-num font-semibold">{fmtNum(grams, 1)} g</span>
            </>
          )}
        </p>
      ) : first ? (
        <p className="text-[11px] text-nx-muted leading-relaxed">
          {first.source === 'inferred' ? 'Medida típica estimada: ' : ''}Equivale a ~
          <span className="text-white font-mono-num">{fmtNum(grams / first.gramsPerUnit, 1)}</span> {pluralizeUnit(first.unitLabel).toLowerCase()} (
          {fmtGrams(first.gramsPerUnit)} g cada)
        </p>
      ) : null}
    </div>
  )
}
