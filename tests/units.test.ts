import { describe, it, expect } from 'vitest'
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
