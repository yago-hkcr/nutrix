import { describe, it, expect } from 'vitest'
import { calcCunningham, calcMifflinStJeor, calculateNutrition, distributeMeals, scaleNutrients, sumNutrients, validateAthleteInput, classifyBmi } from '../src/lib/nutrition/engine'
import type { AthleteInput, Objective } from '../src/lib/nutrition/types'

const baseAthlete: AthleteInput = {
  age: 28,
  sex: 'male',
  heightCm: 180,
  weightKg: 80,
  weeklyWorkouts: 5,
  avgWorkoutDurationMin: 60,
  intensity: 'moderate',
  nonExerciseActivity: 'light',
  sport: 'Musculação',
  mealsPerDay: 5,
  desiredMeals: ['breakfast', 'lunch', 'pre_workout', 'post_workout', 'dinner'],
  objective: 'hypertrophy',
}

describe('Equações de TMB (Mifflin-St Jeor e Cunningham)', () => {
  it('Mifflin-St Jeor masculino bate com fórmula clássica: 10*80 + 6.25*180 - 5*28 + 5 = 1790', () => {
    expect(calcMifflinStJeor('male', 80, 180, 28)).toBeCloseTo(1790, 4)
  })
  it('Mifflin-St Jeor feminino: 10*60 + 6.25*165 - 5*30 - 161 = 1320,25', () => {
    expect(calcMifflinStJeor('female', 60, 165, 30)).toBeCloseTo(1320.25, 4)
  })
  it('Cunningham: 500 + 22 * 64 = 1908', () => {
    expect(calcCunningham(64)).toBe(1908)
  })
  it('Não usa Cunningham quando % de gordura não é informado (não inventa massa magra)', () => {
    const res = calculateNutrition({ ...baseAthlete, bodyFatPct: null, leanMassKg: null })
    expect(res.bmrMethod).toBe('Mifflin-St Jeor')
    expect(res.leanMassKg).toBeNull()
    expect(res.energyAvailability).toBeNull()
    expect(res.bmr).toBe(1790)
  })
  it('Usa Cunningham quando massa magra confiável é informada e é fisiologicamente plausível', () => {
    const res = calculateNutrition({ ...baseAthlete, bodyFatPct: 15 }) // MLG = 68 kg -> C = 1996
    expect(res.leanMassKg).toBe(68)
    expect(res.bmrMethod).toBe('Cunningham')
    expect(res.bmr).toBe(1996)
  })
})

describe('TDEE sem dupla contagem de treino e validação', () => {
  it('TDEE soma apenas custo líquido de exercício além do estilo de vida (MET - 1) e separa tdee de tmb', () => {
    const res = calculateNutrition(baseAthlete)
    expect(res.tdee).toBeGreaterThan(res.bmr * res.lifestyleFactor)
    expect(res.exerciseIncludedInFactor).toBe(false)
    expect(Math.abs(res.tdee - res.nonExerciseTdee - res.exerciseKcalNetPerDay)).toBeLessThanOrEqual(2)
    expect(res.exerciseKcalNetPerDay).toBeLessThan(res.exerciseKcalGrossPerDay)
  })
  it('Treinos zero implica gasto de exercício zero e TDEE = TMB * PAL', () => {
    const res = calculateNutrition({ ...baseAthlete, weeklyWorkouts: 0, avgWorkoutDurationMin: 0 })
    expect(res.exerciseKcalNetPerDay).toBe(0)
    expect(res.tdee).toBe(Math.round(res.bmr * res.lifestyleFactor))
  })
  it('Rejeita entradas inválidas (idade fora da faixa, altura absurda, % gordura impossível)', () => {
    expect(validateAthleteInput({ ...baseAthlete, age: 5 }).valid).toBe(false)
    expect(validateAthleteInput({ ...baseAthlete, heightCm: 50 }).valid).toBe(false)
    expect(validateAthleteInput({ ...baseAthlete, bodyFatPct: 99 }).valid).toBe(false)
  })
})

describe('Objetivos, consistência matemática de macros e proteção clínica', () => {
  const allObjectives: Objective[] = ['hypertrophy', 'muscle_gain', 'weight_loss', 'definition', 'maintenance', 'endurance', 'performance', 'recomposition']

  for (const obj of allObjectives) {
    it(`Objetivo ${obj} possui estratégia própria, macros coerentes (4/4/9) e percentuais somando ~100%`, () => {
      const res = calculateNutrition({ ...baseAthlete, objective: obj, bodyFatPct: 18 })
      expect(res.targetCalories).toBeGreaterThan(1200)
      expect(res.macros.protein.perKg).toBeGreaterThanOrEqual(1.4)
      expect(res.macros.fat.pct).toBeGreaterThanOrEqual(15)
      expect(Math.abs(res.macroCalories - res.targetCalories)).toBeLessThanOrEqual(20)
      expect(Math.abs(res.macros.protein.pct + res.macros.carbs.pct + res.macros.fat.pct - 100)).toBeLessThanOrEqual(0.4)
      expect(res.macros.protein.kcal).toBe(res.macros.protein.grams * 4)
      expect(res.macros.carbs.kcal).toBe(res.macros.carbs.grams * 4)
      expect(res.macros.fat.kcal).toBe(res.macros.fat.grams * 9)
      expect(res.mealDistribution.length).toBe(baseAthlete.desiredMeals!.length)
      // Soma dos gramas por refeição é exata
      expect(res.mealDistribution.reduce((s, m) => s + m.proteinG, 0)).toBe(res.macros.protein.grams)
      expect(res.mealDistribution.reduce((s, m) => s + m.carbsG, 0)).toBe(res.macros.carbs.grams)
      expect(res.mealDistribution.reduce((s, m) => s + m.fatG, 0)).toBe(res.macros.fat.grams)
    })
  }

  it('Emagrecimento não gera déficit extremo (máximo ~20%) e respeita piso calórico', () => {
    const smallFemale: AthleteInput = {
      ...baseAthlete,
      sex: 'female',
      age: 40,
      weightKg: 55,
      heightCm: 158,
      objective: 'weight_loss',
      weeklyWorkouts: 2,
    }
    const res = calculateNutrition(smallFemale)
    expect(res.targetCalories).toBeGreaterThanOrEqual(Math.max(1200, res.bmr * 0.9))
    expect(res.goalAdjustmentPct).toBeGreaterThanOrEqual(-20)
  })

  it('Menor de idade bloqueia prescrição e déficit energético', () => {
    const res = calculateNutrition({ ...baseAthlete, age: 16, objective: 'weight_loss' })
    expect(res.prescriptionAllowed).toBe(false)
    expect(res.targetCalories).toBeGreaterThanOrEqual(res.tdee)
    expect(res.macros.protein.perKg).toBeLessThanOrEqual(1.6)
    expect(res.clinicalFlags).toContain('MINOR')
  })

  it('Gestação e histórico de transtorno alimentar bloqueiam prescrição automática', () => {
    const pregnant = calculateNutrition({ ...baseAthlete, sex: 'female', pregnant: true, objective: 'weight_loss' })
    expect(pregnant.prescriptionAllowed).toBe(false)
    expect(pregnant.goalAdjustmentPct).toBe(0)
    const ed = calculateNutrition({ ...baseAthlete, eatingDisorderHistory: true, objective: 'weight_loss' })
    expect(ed.prescriptionAllowed).toBe(false)
    expect(ed.warnings.some((w) => w.code === 'TA_HISTORY')).toBe(true)
  })

  it('Detecta e corrige risco de baixa disponibilidade energética (RED-S) quando EA < 30', () => {
    const athlete: AthleteInput = {
      ...baseAthlete,
      weightKg: 65,
      bodyFatPct: 10, // FFM = 58.5 kg -> gasto diário treino alto + déficit geraria EA < 30
      sport: 'Ciclismo',
      intensity: 'very_high',
      weeklyWorkouts: 10,
      avgWorkoutDurationMin: 120,
      objective: 'weight_loss',
    }
    const res = calculateNutrition(athlete)
    expect(res.energyAvailability).not.toBeNull()
    expect(res.energyAvailability!).toBeGreaterThanOrEqual(30)
  })

  it('Endurance prioriza carboidratos (>= ~4,5 g/kg)', () => {
    const res = calculateNutrition({ ...baseAthlete, objective: 'endurance', weeklyWorkouts: 6, avgWorkoutDurationMin: 90 })
    expect(res.macros.carbs.perKg).toBeGreaterThanOrEqual(4.5)
  })

  it('Hidratação varia com clima e treino (não é meta universal)', () => {
    const temp = calculateNutrition({ ...baseAthlete, climate: 'temperate' })
    const hot = calculateNutrition({ ...baseAthlete, climate: 'hot' })
    expect(hot.waterTrainingDayMl).toBeGreaterThan(temp.waterTrainingDayMl)
    expect(hot.waterTrainingDayMl).toBeGreaterThan(hot.waterRestDayMl)
  })
})

describe('IMC e classificação', () => {
  it('IMC correto e nota explicativa sobre massa muscular', () => {
    expect(classifyBmi(22.5, 30).category).toContain('Eutrofia')
    expect(classifyBmi(28, 30).category).toContain('Sobrepeso')
    expect(classifyBmi(20, 16).note).toContain('percentis')
  })
})

describe('Escala de nutrientes e somas', () => {
  it('Escala proporcional por 100g e soma nutrientes', () => {
    const n = scaleNutrients({ calories_100g: 128, protein_100g: 2.5, carbs_100g: 28.1, fat_100g: 0.2, fiber_100g: 1.6 }, 250)
    expect(n.calories).toBe(320)
    expect(n.protein).toBe(6.3) // arredondamento padrão de rótulo em 1 casa decimal
    expect(n.carbs).toBeCloseTo(70.3, 1)
    const s = sumNutrients([n, n])
    expect(s.calories).toBe(640)
  })
  it('Distribuição em refeições arbitrárias (2 refeições) bate totais exatos', () => {
    const d = distributeMeals({ calories: 2000, proteinG: 150, carbsG: 200, fatG: 60, mealsPerDay: 2 })
    expect(d).toHaveLength(2)
    expect(d.reduce((s, x) => s + x.proteinG, 0)).toBe(150)
    expect(d.reduce((s, x) => s + x.carbsG, 0)).toBe(200)
    expect(d.reduce((s, x) => s + x.fatG, 0)).toBe(60)
  })
})
