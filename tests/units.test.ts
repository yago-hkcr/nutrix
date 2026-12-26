import { describe, it, expect } from 'vitest'
import { todayStr, dateStrOffset } from '../src/lib/server/dates'
import { cmToInches, feetInchesToCm, inchesToCm, kJToKcal, kgToLb, lbToKg, quantityToGrams } from '../src/lib/nutrition/units'

describe('Conversões de unidades', () => {
  it('Converte lb <-> kg com exatidão padrão internacional', () => {
    expect(lbToKg(220.46226218)).toBeCloseTo(100, 5)
    expect(kgToLb(1)).toBeCloseTo(2.2046226218, 6)
  })
  it('Converte polegadas, pés e cm', () => {
    expect(inchesToCm(70)).toBeCloseTo(177.8, 5)
    expect(cmToInches(180)).toBeCloseTo(70.8661, 3)
    expect(feetInchesToCm(6, 0)).toBeCloseTo(182.88, 5)
  })
  it('Converte kJ para kcal (1 kJ = 0,239006 kcal)', () => {
    expect(kJToKcal(4184)).toBeCloseTo(1000, 1)
  })
  it('quantityToGrams lida com unidades domésticas e sólidas', () => {
    expect(quantityToGrams(2, 'unidade', 50)).toBe(100)
    expect(quantityToGrams(3, 'colher de sopa')).toBe(45)
    expect(quantityToGrams(1, 'xícara')).toBe(160)
    expect(quantityToGrams(2, 'porção', 80, 80)).toBe(160)
    expect(quantityToGrams(2, 'kg')).toBe(2000)
  })
})


describe('Fuso horário do aplicativo (APP_TIMEZONE)', () => {
  it('todayStr e dateStrOffset usam America/Sao_Paulo (não o fuso do servidor) e são consistentes', () => {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
    expect(todayStr()).toBe(fmt.format(new Date()))
    expect(dateStrOffset(0)).toBe(todayStr())
    const yesterday = dateStrOffset(-1)
    expect(yesterday < todayStr()).toBe(true)
    const diffDays = (new Date(`${todayStr()}T12:00:00Z`).getTime() - new Date(`${yesterday}T12:00:00Z`).getTime()) / 86400000
    expect(diffDays).toBe(1)
  })
})
