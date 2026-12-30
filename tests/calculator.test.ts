import { describe, expect, it } from 'vitest'
import { computeLabelPer100, factorToPer100, kcalFromMacros, macroPercents, recipeSummary, scalePer100 } from '../src/lib/nutrition/calculator'

describe('calculadora de rótulo — conversão para 100 g', () => {
  it('por 100 g mantém os valores', () => {
    const p = computeLabelPer100({ basis: 'per100', basisGrams: 100, kcal: 120, protein: 5, carbs: 20, fat: 2, fiber: 1, sodiumMg: 80 })
    expect(p).toMatchObject({ kcal: 120, protein: 5, carbs: 20, fat: 2, fiber: 1, sodiumMg: 80, factor: 1 })
  })

  it('por porção converte para 100 g (porção de 30 g com 90 kcal → 300 kcal/100 g)', () => {
    expect(factorToPer100('portion', 30)).toBeCloseTo(100 / 30, 5)
    const p = computeLabelPer100({ basis: 'portion', basisGrams: 30, kcal: 90, protein: 6, carbs: 9, fat: 3, sodiumMg: 60 })
    expect(p.kcal).toBe(300)
    expect(p.protein).toBe(20)
    expect(p.carbs).toBe(30)
    expect(p.fat).toBe(10)
    expect(p.sodiumMg).toBe(200)
  })

  it('pela embalagem inteira converte para 100 g (pacote de 90 g com 450 kcal → 500 kcal/100 g)', () => {
    const p = computeLabelPer100({ basis: 'package', basisGrams: 90, kcal: 450, protein: 4.5, carbs: 54, fat: 22.5 })
    expect(p.kcal).toBe(500)
    expect(p.protein).toBe(5)
    expect(p.carbs).toBe(60)
    expect(p.fat).toBe(25)
  })

  it('sem kcal informada, calcula pelos macronutrientes (4/4/9)', () => {
    expect(kcalFromMacros(10, 20, 5)).toBe(165)
    const p = computeLabelPer100({ basis: 'per100', basisGrams: 100, kcal: null, protein: 10, carbs: 20, fat: 5 })
    expect(p.kcal).toBe(165)
    expect(p.kcalFromMacros).toBe(165)
    expect(p.kcalDiffPct).toBeNull()
  })

  it('aponta a diferença entre a kcal do rótulo e a calculada pelos macros', () => {
    const p = computeLabelPer100({ basis: 'per100', basisGrams: 100, kcal: 200, protein: 10, carbs: 20, fat: 5 })
    expect(p.kcalFromMacros).toBe(165)
    expect(p.kcalDiffPct).not.toBeNull()
    expect(Math.abs(p.kcalDiffPct!)).toBeGreaterThan(15)
  })
})

describe('calculadora — escalas e percentuais', () => {
  it('escala por gramas e calcula percentual calórico dos macros', () => {
    const n = scalePer100({ calories: 128, protein: 2.5, carbs: 28.1, fat: 0.2, fiber: 1.6 }, 150)
    expect(n.calories).toBe(192)
    expect(n.protein).toBe(3.8)
    expect(n.fiber).toBe(2.4)
    const pct = macroPercents(20, 50, 10)
    expect(pct.protein + pct.carbs + pct.fat).toBeGreaterThan(99)
    expect(pct.protein + pct.carbs + pct.fat).toBeLessThan(101)
  })

  it('resume uma receita: total, por 100 g do peso final e por porção', () => {
    const frango = { calories_100g: 165, protein_100g: 31, carbs_100g: 0, fat_100g: 3.6, fiber_100g: 0 }
    const arroz = { calories_100g: 128, protein_100g: 2.5, carbs_100g: 28.1, fat_100g: 0.2, fiber_100g: 1.6 }
    const r = recipeSummary(
      [
        { food: frango, grams: 200 },
        { food: arroz, grams: 300 },
      ],
      500,
      4,
    )
    expect(r.rawWeightG).toBe(500)
    expect(r.finalWeightG).toBe(500)
    expect(r.servingG).toBe(125)
    expect(r.total.calories).toBe(714) // 330 + 384
    expect(r.per100.calories).toBe(143) // 714 / 5
    expect(r.perServing.calories).toBe(179) // 714 / 4 → 178,5 arredonda 179
    expect(r.perServing.protein).toBeCloseTo((62 + 7.5) / 4, 1)
    // Peso final diferente (cozimento perde água): per100 sobe, por porção usa o peso final
    const r2 = recipeSummary([{ food: arroz, grams: 300 }], 450, 3)
    expect(r2.servingG).toBe(150)
    expect(r2.per100.calories).toBe(85) // 384 / 4,5
  })

  it('receita sem peso final usa a soma dos ingredientes; porções inválidas caem para 1', () => {
    const r = recipeSummary([{ food: { calories_100g: 100, protein_100g: 10, carbs_100g: 10, fat_100g: 1 }, grams: 200 }], null, 0)
    expect(r.finalWeightG).toBe(200)
    expect(r.servings).toBe(1)
    expect(r.perServing.calories).toBe(200)
    expect(r.per100.calories).toBe(100)
  })
})
