import { describe, it, expect } from 'vitest'
import { findSubstitutions, isFoodForbidden } from '../src/lib/nutrition/substitutions'
import { TACO_SEED, USDA_SEED } from '../src/lib/db/seed-foods'
import type { FoodItem } from '../src/lib/nutrition/types'
import { generateMealPlan } from '../src/lib/nutrition/meal-planner'
import { calculateNutrition } from '../src/lib/nutrition/engine'

let nextId = 1
function toFood(s: (typeof TACO_SEED)[number]): FoodItem {
  return {
    id: nextId++,
    owner_id: null,
    source_code: s.source,
    source_name: s.source,
    external_id: s.external_id,
    name: s.name,
    international_name: s.international_name ?? null,
    category: s.category,
    brand: null,
    barcode: null,
    calories_100g: s.calories_100g,
    protein_100g: s.protein_100g,
    carbs_100g: s.carbs_100g,
    fat_100g: s.fat_100g,
    saturated_fat_100g: s.saturated_fat_100g ?? null,
    fiber_100g: s.fiber_100g ?? null,
    sugars_100g: null,
    sodium_mg_100g: s.sodium_mg_100g ?? null,
    serving_size_g: 100,
    unit_weight_g: s.unit_weight_g ?? null,
    prep_state: s.prep_state,
    country: 'BR',
    budget_tier: s.budget_tier ?? 'medium',
    image_url: null,
    verified: 1,
    updated_at: '',
    allergens: s.allergens || [],
    tags: s.tags || [],
  } as FoodItem
}

const catalog: FoodItem[] = [...TACO_SEED, ...USDA_SEED].map(toFood)

describe('Filtro de alergias, preferências e substituição nutricional', () => {
  it('Bloqueia amendoim e derivados para alérgico a amendoim', () => {
    const peanuts = catalog.find((f) => f.name === 'Amendoim cru')!
    expect(isFoodForbidden(peanuts, { allergies: ['amendoim'] }).forbidden).toBe(true)
  })
  it('Bloqueia laticínios para intolerância a lactose e leite', () => {
    const milk = catalog.find((f) => f.name === 'Leite integral (3,25% gordura)')!
    const yogurt = catalog.find((f) => f.name === 'Iogurte natural integral')!
    expect(isFoodForbidden(milk, { intolerances: ['lactose'] }).forbidden).toBe(true)
    expect(isFoodForbidden(yogurt, { allergies: ['leite'] }).forbidden).toBe(true)
  })
  it('Vegano rejeita frango, ovo e leite, mas aceita arroz, feijão e tofu', () => {
    const chicken = catalog.find((f) => f.name === 'Peito de frango grelhado sem pele')!
    const egg = catalog.find((f) => f.name === 'Ovo de galinha cozido (duro)')!
    const tofu = catalog.find((f) => f.name === 'Tofu firme')!
    expect(isFoodForbidden(chicken, { preferences: ['vegan'] }).forbidden).toBe(true)
    expect(isFoodForbidden(egg, { preferences: ['vegan'] }).forbidden).toBe(true)
    expect(isFoodForbidden(tofu, { preferences: ['vegan'] }).forbidden).toBe(false)
  })
  it('Restrição halal e sem carne suína bloqueiam lombo suíno', () => {
    const pork = catalog.find((f) => f.name.includes('Lombo suíno'))!
    expect(isFoodForbidden(pork, { religiousRestrictions: ['no_pork'] }).forbidden).toBe(true)
    expect(isFoodForbidden(pork, { religiousRestrictions: ['halal'] }).forbidden).toBe(true)
  })
  it('Substituição oferece alternativas equivalentes em calorias/proteína sem oferecer alérgeno', () => {
    const chicken = catalog.find((f) => f.name === 'Peito de frango grelhado sem pele')!
    const alts = findSubstitutions(chicken, 150, catalog, { allergies: ['peixe', 'frutos_do_mar'] }, 5)
    expect(alts.length).toBeGreaterThan(0)
    for (const a of alts) {
      expect(a.food.name).not.toMatch(/atum|salmão|tilápia|camarão/i)
      expect(Math.abs(a.deltaCaloriesPct)).toBeLessThan(35)
    }
  })
})

describe('Gerador automático de dieta', () => {
  const baseAthlete = {
    age: 30,
    sex: 'male' as const,
    heightCm: 180,
    weightKg: 80,
    weeklyWorkouts: 5,
    avgWorkoutDurationMin: 60,
    intensity: 'moderate' as const,
    nonExerciseActivity: 'light' as const,
    sport: 'Musculação',
    mealsPerDay: 4,
    objective: 'hypertrophy' as const,
  }

  it('Gera plano diário e semanal com totais próximos à meta e sem alérgenos', () => {
    const input = { ...baseAthlete, allergies: ['leite', 'lactose', 'amendoim'] }
    const nut = calculateNutrition(input)
    const res = generateMealPlan({
      scope: 'weekly',
      nutrition: nut,
      athlete: { ...input, budgetLevel: 'low' },
      catalog,
      startDate: '2026-12-28',
      seed: 42,
    })
    expect(res.items.length).toBeGreaterThan(50)
    expect(res.daysSummary).toHaveLength(7)
    for (const item of res.items) {
      expect(item.foodName).not.toMatch(/leite|queijo|iogurte|amendoim/i)
      expect(item.quantityG).toBeGreaterThan(0)
    }
    for (const day of res.daysSummary) {
      // Totais gerados dentro de tolerância razoável da meta calórica (< 15%)
      expect(Math.abs(day.deltaCaloriesPct)).toBeLessThan(15)
    }
  })

  it('Bloqueia geração automática para perfil clínico protegido (prescriptionAllowed=false)', () => {
    const nut = calculateNutrition({ ...baseAthlete, pregnant: true, sex: 'female' })
    expect(() =>
      generateMealPlan({
        scope: 'daily',
        nutrition: nut,
        athlete: { age: 30, mealsPerDay: 4 },
        catalog,
        startDate: '2026-12-28',
      }),
    ).toThrow(/bloqueada por segurança/i)
  })

  it('Plano vegano gerado não contém alimentos de origem animal', () => {
    const veganInput = { ...baseAthlete, preferences: ['vegan'] }
    const nut = calculateNutrition(veganInput)
    const res = generateMealPlan({
      scope: 'daily',
      nutrition: nut,
      athlete: { ...veganInput },
      catalog,
      startDate: '2026-12-28',
      seed: 77,
    })
    for (const it of res.items) {
      expect(it.foodName).not.toMatch(/frango|ovo|leite|queijo|salmão|tilápia|atum|carne/i)
    }
  })
})
