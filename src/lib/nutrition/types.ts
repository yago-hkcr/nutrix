/**
 * NUTRIX — Tipos centrais do domínio nutricional
 * Todos os cálculos são determinísticos e independentes de IA.
 */

export type Sex = 'male' | 'female'

export type Objective =
  | 'hypertrophy'
  | 'muscle_gain'
  | 'weight_loss'
  | 'definition'
  | 'maintenance'
  | 'endurance'
  | 'performance'
  | 'recomposition'

export const OBJECTIVES: { value: Objective; label: string; short: string; description: string }[] = [
  { value: 'hypertrophy', label: 'Hipertrofia', short: 'Hipertrofia', description: 'Superávit calórico moderado e controlado com proteína suficiente para síntese muscular.' },
  { value: 'muscle_gain', label: 'Ganho de massa muscular', short: 'Ganho muscular', description: 'Superávit energético leve a moderado priorizando ganho de massa magra com mínimo acúmulo de gordura.' },
  { value: 'weight_loss', label: 'Emagrecimento', short: 'Emagrecimento', description: 'Déficit calórico moderado e proteína elevada para preservar massa muscular e saciedade.' },
  { value: 'definition', label: 'Definição muscular', short: 'Definição', description: 'Déficit controlado com proteína alta e carboidratos ajustados ao volume de treino.' },
  { value: 'maintenance', label: 'Manutenção', short: 'Manutenção', description: 'Equilíbrio energético para sustentar peso, composição corporal e rotina de treinos.' },
  { value: 'endurance', label: 'Resistência esportiva', short: 'Resistência', description: 'Carboidratos elevados para suporte do glicogênio muscular em esportes de endurance.' },
  { value: 'performance', label: 'Performance esportiva', short: 'Performance', description: 'Disponibilidade energética otimizada para recuperação e rendimento máximo no treino.' },
  { value: 'recomposition', label: 'Recomposição corporal', short: 'Recomposição', description: 'Equilíbrio calórico levemente negativo com proteína alta para perda de gordura e ganho muscular simultâneos.' },
]

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high' | 'very_high'
export type Intensity = 'low' | 'moderate' | 'high' | 'very_high'
export type Climate = 'temperate' | 'hot' | 'humid_hot'
export type PrepState = 'raw' | 'cooked' | 'baked' | 'fried' | 'processed' | 'prepared' | 'dry' | 'unknown'
export type UnitSystem = 'metric' | 'imperial'

export type MealType =
  | 'breakfast'
  | 'morning_snack'
  | 'lunch'
  | 'pre_workout'
  | 'post_workout'
  | 'afternoon_snack'
  | 'dinner'
  | 'supper'

export const MEAL_TYPES: { value: MealType; label: string }[] = [
  { value: 'breakfast', label: 'Café da manhã' },
  { value: 'morning_snack', label: 'Lanche da manhã' },
  { value: 'lunch', label: 'Almoço' },
  { value: 'pre_workout', label: 'Pré-treino' },
  { value: 'post_workout', label: 'Pós-treino' },
  { value: 'afternoon_snack', label: 'Lanche da tarde' },
  { value: 'dinner', label: 'Jantar' },
  { value: 'supper', label: 'Ceia' },
]

export type FoodCategory =
  | 'meats'
  | 'poultry'
  | 'fish'
  | 'seafood'
  | 'fruits'
  | 'vegetables'
  | 'grains'
  | 'legumes'
  | 'dairy'
  | 'eggs'
  | 'nuts'
  | 'seeds'
  | 'beverages'
  | 'supplements'
  | 'processed'
  | 'ready_meals'
  | 'recipes'
  | 'oils_fats'
  | 'other'

export const FOOD_CATEGORIES: { value: FoodCategory; label: string }[] = [
  { value: 'meats', label: 'Carnes' },
  { value: 'poultry', label: 'Frangos e aves' },
  { value: 'fish', label: 'Peixes' },
  { value: 'seafood', label: 'Frutos do mar' },
  { value: 'fruits', label: 'Frutas' },
  { value: 'vegetables', label: 'Vegetais' },
  { value: 'grains', label: 'Cereais, tubérculos e pães' },
  { value: 'legumes', label: 'Leguminosas' },
  { value: 'dairy', label: 'Laticínios' },
  { value: 'eggs', label: 'Ovos' },
  { value: 'nuts', label: 'Oleaginosas' },
  { value: 'seeds', label: 'Sementes' },
  { value: 'beverages', label: 'Bebidas' },
  { value: 'supplements', label: 'Suplementos' },
  { value: 'processed', label: 'Produtos industrializados' },
  { value: 'ready_meals', label: 'Refeições prontas' },
  { value: 'recipes', label: 'Receitas' },
  { value: 'oils_fats', label: 'Óleos e gorduras' },
  { value: 'other', label: 'Outros' },
]

export const HEALTH_CONDITION_OPTIONS = [
  { value: 'diabetes', label: 'Diabetes (tipo 1 ou 2)' },
  { value: 'kidney_disease', label: 'Doença renal crônica' },
  { value: 'cardiovascular', label: 'Doença cardiovascular' },
  { value: 'hypertension', label: 'Hipertensão arterial' },
  { value: 'thyroid', label: 'Distúrbio de tireoide' },
  { value: 'liver_disease', label: 'Doença hepática' },
  { value: 'celiac', label: 'Doença celíaca / gluten sensibilidade grave' },
  { value: 'cancer', label: 'Tratamento oncológico' },
  { value: 'other_clinical', label: 'Outra condição clínica relevante' },
]

export interface AthleteInput {
  fullName?: string
  age: number
  sex: Sex
  heightCm: number
  weightKg: number
  country?: string
  unitSystem?: UnitSystem
  bodyFatPct?: number | null
  muscleMassKg?: number | null
  leanMassKg?: number | null
  sport?: string
  weeklyWorkouts: number
  avgWorkoutDurationMin: number
  intensity: Intensity
  workoutTimes?: string[] // ex: ['morning', 'evening']
  experienceLevel?: 'beginner' | 'intermediate' | 'advanced' | 'elite'
  nonExerciseActivity: ActivityLevel
  climate?: Climate
  allergies?: string[]
  intolerances?: string[]
  preferences?: string[] // ex: vegetarian, vegan, pescatarian
  religiousRestrictions?: string[] // ex: halal, kosher, no_pork, no_beef
  dislikedFoods?: string[]
  mealsPerDay: number
  desiredMeals?: MealType[]
  healthConditions?: string[]
  pregnant?: boolean
  eatingDisorderHistory?: boolean
  objective: Objective
  targetWeightKg?: number | null
  budgetLevel?: 'low' | 'medium' | 'high'
}

export interface WarningItem {
  code: string
  severity: 'info' | 'warning' | 'critical'
  title: string
  message: string
}

export interface MacroValue {
  grams: number
  perKg: number
  kcal: number
  pct: number
}

export interface MealSlotTarget {
  mealType: MealType
  label: string
  sharePct: number
  calories: number
  proteinG: number
  carbsG: number
  fatG: number
}

export interface NutritionResult {
  bmr: number
  bmrMethod: 'Mifflin-St Jeor' | 'Cunningham'
  bmrFormula: string
  mifflinBmr: number
  cunninghamBmr: number | null
  bmrExplanation: string
  lifestyleFactor: number
  tdee: number
  tdeeMethod: string
  exerciseKcalGrossPerDay: number
  exerciseKcalNetPerDay: number
  exerciseIncludedInFactor: false
  nonExerciseTdee: number
  goalAdjustmentPct: number
  goalAdjustmentKcal: number
  targetCalories: number
  macroCalories: number
  roundingDeltaKcal: number
  bmi: number
  bmiCategory: string
  bmiNote: string
  leanMassKg: number | null
  leanMassSource: 'informed' | 'from_body_fat' | 'not_available'
  fatMassKg: number | null
  energyAvailability: number | null // kcal/kg FFM/dia (somente se FFM conhecida)
  energyAvailabilityStatus: 'adequate' | 'suboptimal' | 'low' | 'not_calculated'
  waterDailyAvgMl: number
  waterTrainingDayMl: number
  waterRestDayMl: number
  fiberG: number
  macros: {
    protein: MacroValue
    carbs: MacroValue
    fat: MacroValue
  }
  mealDistribution: MealSlotTarget[]
  prescriptionAllowed: boolean
  clinicalFlags: string[]
  warnings: WarningItem[]
  explanations: string[]
  /** Referências científicas usadas no cálculo (transparência metodológica). */
  evidenceReferences?: string[]
}

export interface FoodItem {
  id: number
  owner_id: number | null
  source_code: string
  source_name?: string
  external_id: string | null
  name: string
  international_name: string | null
  category: FoodCategory | string
  brand: string | null
  barcode: string | null
  calories_100g: number | null
  protein_100g: number | null
  carbs_100g: number | null
  fat_100g: number | null
  saturated_fat_100g: number | null
  fiber_100g: number | null
  sugars_100g: number | null
  sodium_mg_100g: number | null
  vitamins?: Record<string, number> | null
  minerals?: Record<string, number> | null
  serving_size_g: number | null
  serving_label?: string | null
  unit_weight_g: number | null
  prep_state: PrepState | string
  country: string | null
  budget_tier: 'low' | 'medium' | 'high' | null
  image_url: string | null
  reference_label?: string | null
  verified: number
  allergens?: string[]
  tags?: string[]
  updated_at: string
}

export interface NutrientFacts {
  calories: number
  protein: number
  carbs: number
  fat: number
  saturatedFat: number | null
  fiber: number | null
  sugars: number | null
  sodiumMg: number | null
  completeMacros: boolean
}
