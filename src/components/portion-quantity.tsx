'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { NumberField, Select, Skeleton, cn } from './ui'
import { buildPortionOptions, pluralizeUnit, type PortionFoodLike } from '@/lib/nutrition/portions'

function fmtNum(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '0'
  const f = 10 ** digits
  const rounded = Math.round(n * f) / f
  return rounded.toLocaleString('pt-BR', { maximumFractionDigits: digits })
}

export interface PortionSelection {
  unitLabel: string
  qty: number
  gramsPerUnit: number
}

/**
 * Campo de quantidade reutilizável em todo o app: permite informar o alimento
 * POR GRAMAS ou POR PORÇÕES CASEIRAS (colher, fatia, unidade, copo, dose...).
 * Ex.: "1 colher de sopa = 25 g" → escolha "colher de sopa" e digite 2 → 50 g.
 * As porções vêm do banco (food_portions) e, quando não existem, são deduzidas do rótulo
 * de porção ou de medidas típicas do alimento.
 */
export function PortionQuantity({
  food,
  portions,
  grams,
  onGramsChange,
  compact = false,
  loading = false,
  label = 'Quantidade',
  showChips = true,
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
  showChips?: boolean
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
    setUnitKey(key)
    if (key === 'g') return
    const opt = options.find((o) => o.key === key)
    if (opt) onGramsChange(Math.round(opt.gramsPerUnit * 10) / 10)
  }

  const first = options[0]

  if (compact) {
    return (
      <div className={cn('flex items-center gap-1.5 min-w-0', className)}>
        <Select
          value={unitKey}
          onChange={(e) => selectUnit(e.target.value)}
          aria-label="Unidade de medida (gramas ou porção)"
          className="w-[6.5rem] sm:w-36 px-2 py-1.5 pr-6 text-[11px] font-mono-num shrink-0"
        >
          <option value="g">Gramas (g)</option>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.unitLabel}
            </option>
          ))}
        </Select>
        {active ? (
          <NumberField
            min={0.1}
            max={500}
            value={qty}
            onValueChange={(q) => onGramsChange(Math.round(q * active.gramsPerUnit * 10) / 10)}
            aria-label={`Quantidade em ${active.unitLabel}`}
            className="w-16 py-1.5 text-xs font-mono-num"
          />
        ) : (
          <NumberField
            min={1}
            max={5000}
            value={grams}
            onValueChange={onGramsChange}
            aria-label="Quantidade em gramas"
            className="w-16 py-1.5 text-xs font-mono-num"
          />
        )}
        <span className="text-[11px] text-nx-muted shrink-0 whitespace-nowrap" title={active ? `1 ${active.unitLabel.toLowerCase()} = ${fmtNum(active.gramsPerUnit, 2)} g` : undefined}>
          {active ? `= ${fmtNum(grams, 1)} g` : 'g'}
        </span>
      </div>
    )
  }

  return (
    <div className={cn('space-y-3', className)}>
      <div className="space-y-2">
        <label className="nx-label">{label}</label>
        <Select
          value={unitKey}
          onChange={(e) => selectUnit(e.target.value)}
          aria-label="Unidade de medida (gramas ou porção)"
          className="w-full"
        >
          <option value="g">Gramas (g)</option>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.unitLabel} ({fmtNum(o.gramsPerUnit, 2)} g cada)
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <NumberField
            key={unitKey}
            min={active ? 0.1 : 1}
            max={active ? 500 : 5000}
            value={active ? qty : grams}
            onValueChange={(v) => (active ? onGramsChange(Math.round(v * active.gramsPerUnit * 10) / 10) : onGramsChange(v))}
            aria-label={active ? `Quantidade em ${active.unitLabel}` : 'Quantidade em gramas'}
            className="w-28 shrink-0 font-mono-num"
          />
          <span className="text-xs text-nx-muted min-w-0 flex-1 truncate" title={active ? pluralizeUnit(active.unitLabel) : 'gramas'}>
            {active ? pluralizeUnit(active.unitLabel) : 'gramas'}
          </span>
          {active && (
            <span className="text-sm font-mono-num font-semibold text-[#d4ff3f] shrink-0">= {fmtNum(grams, 1)} g</span>
          )}
        </div>
        {active ? (
          <p className="text-[11px] text-nx-muted leading-relaxed">
            1 {active.unitLabel.toLowerCase()} = <span className="text-white font-mono-num">{fmtNum(active.gramsPerUnit, 2)} g</span> · Total: <span className="text-[#d4ff3f] font-mono-num font-semibold">{fmtNum(grams, 1)} g</span>
          </p>
        ) : first ? (
          <p className="text-[11px] text-nx-muted leading-relaxed">
            Equivale a ~<span className="text-white font-mono-num">{fmtNum(grams / first.gramsPerUnit, 1)}</span> {pluralizeUnit(first.unitLabel).toLowerCase()} ({fmtNum(first.gramsPerUnit, 2)} g cada)
          </p>
        ) : null}
      </div>

      {showChips && (
        <div>
          <div className="text-[11px] text-nx-muted mb-1.5">Ou toque em uma porção conhecida (1 unidade):</div>
          {loading ? (
            <div className="flex gap-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-9 flex-1 rounded-xl" />
              ))}
            </div>
          ) : options.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {options.map((o) => {
                const isActive = unitKey === o.key
                return (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => selectUnit(o.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all active:scale-[0.98] ${isActive ? 'bg-[#d4ff3f] text-[#080808] border-[#d4ff3f] font-semibold' : 'border-nx-border text-nx-muted hover:text-white hover:border-white/20'}`}
                  >
                    {isActive && <Check className="w-3.5 h-3.5" />}
                    {o.unitLabel} <span className="opacity-70">({fmtNum(o.gramsPerUnit, 2)} g)</span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
