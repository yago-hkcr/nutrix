/**
 * NUTRIX — Motor matemático nutricional determinístico
 *
 * Equações e referências científicas utilizadas (revisão 2026 — diretrizes mais recentes):
 * - Mifflin-St Jeor (1990): Am J Clin Nutr 51(2):241-7 — equação preditiva de TMB.
 *   Homens: TMB = 10*P + 6,25*A - 5*I + 5
 *   Mulheres: TMB = 10*P + 6,25*A - 5*I - 161
 *   (P = peso em kg, A = altura em cm, I = idade em anos. Saída em kcal/dia.)
 * - Cunningham (1980): Am J Clin Nutr 33:2372-4 — TMB = 500 + 22 * MLG (massa livre de gordura).
 *   Utilizada apenas quando MLG é confiável (fornecida ou derivada de % de gordura informado)
 *   e o resultado é fisiologicamente plausível (0,70–1,40x Mifflin).
 * - Gasto energético de exercício: equação de MET do ACSM / Compendium of Physical Activities:
 *   kcal/min = MET * 3,5 * P / 200. Somamos o custo LÍQUIDO (MET - 1) para não contar duas vezes
 *   o metabolismo de repouso já embutido na TMB.
 * - Fator PAL de estilo de vida (sem treino estruturado): 1,2 (sedentário) a 1,6 (muito ativo).
 *   TDEE = TMB * PAL_estilo_vida + Gasto_Exercicio_Liquido_Diario. Nenhum treino é contado duas vezes.
 * - Proteína: ISSN Position Stand (Jäger et al., 2017) 1,4–2,0 g/kg; Morton et al. (BJSM 2018)
 *   meta-análise de 49 estudos (1,6 g/kg com platô em ~2,2 g/kg); Helms et al. (JISSN 2014) e
 *   Longland et al. (AJCN 2016) para déficit energético em atletas magros (2,3–2,4 g/kg).
 * - Distribuição proteica: ~0,4 g/kg por refeição em 4 refeições (Schoenfeld & Aragon, JISSN 2018).
 * - Carboidratos: faixas do ACSM/AND/DC Joint Position Statement (2016) por volume de treino
 *   (3–5 g/kg moderado; 5–7 g/kg moderado-alto; 8–12 g/kg muito alto).
 * - Gordura: mínimo de 0,7 g/kg e ≥20% das calorias para saúde endócrina (ISSN; ACSM 2016).
 * - Fibras: WHO 2023 (≥25 g/dia para adultos) combinada à DRI 14 g/1.000 kcal (National Academies).
 * - Disponibilidade energética (EA): IOC Consensus Statement on RED-S 2023 (Mountjoy et al., BJSM):
 *   <30 kcal/kg FFM/dia = baixa (risco); 30–45 = subótima/reduzida; ≥45 = adequada.
 * - Ajustes de energia por objetivo: ISSN Position Stand on Diets and Body Composition
 *   (Aragon et al., JISSN 2017) — superávit leve a moderado e déficit moderado preservando massa magra.
 */

import type {
  ActivityLevel,
  AthleteInput,
  Climate,
  Intensity,
  MealSlotTarget,
  MealType,
  NutritionResult,
  Objective,
  WarningItem,
} from './types'
import { MEAL_TYPES } from './types'

const round1 = (n: number) => Math.round(n * 10) / 10
const round0 = (n: number) => Math.round(n)

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentário fora do treino (trabalho sentado)',
  light: 'Levemente ativo fora do treino (em pé ocasionalmente)',
  moderate: 'Moderadamente ativo fora do treino (trabalho ativo/caminhadas)',
  high: 'Muito ativo fora do treino (trabalho físico)',
  very_high: 'Extremamente ativo fora do treino (trabalho braçal pesado)',
}

/** Fator PAL que representa APENAS estilo de vida fora do treino estruturado. */
export const LIFESTYLE_PAL: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.3,
  moderate: 1.4,
  high: 1.5,
  very_high: 1.6,
}

/** METs médios por modalidade e intensidade (Compendium of Physical Activities). */
const MET_TABLE: Record<string, Record<Intensity, number>> = {
  musculacao: { low: 3.5, moderate: 5.0, high: 6.0, very_high: 7.0 },
  corrida: { low: 6.5, moderate: 8.3, high: 10.5, very_high: 12.0 },
  ciclismo: { low: 4.5, moderate: 6.8, high: 8.5, very_high: 11.0 },
  crossfit: { low: 5.5, moderate: 8.0, high: 10.0, very_high: 12.0 },
  natacao: { low: 5.0, moderate: 7.0, high: 9.0, very_high: 11.0 },
  futebol: { low: 6.0, moderate: 7.5, high: 9.5, very_high: 10.5 },
  basquete: { low: 5.5, moderate: 7.0, high: 8.5, very_high: 10.0 },
  tenis: { low: 5.0, moderate: 7.3, high: 8.0, very_high: 9.5 },
  lutas: { low: 6.0, moderate: 9.0, high: 10.5, very_high: 12.0 },
  caminhada: { low: 2.8, moderate: 3.5, high: 4.5, very_high: 5.5 },
  yoga: { low: 2.5, moderate: 3.0, high: 3.5, very_high: 4.0 },
  hiit: { low: 7.0, moderate: 9.0, high: 11.0, very_high: 13.0 },
  volei: { low: 3.5, moderate: 5.0, high: 6.5, very_high: 8.0 },
  handebol: { low: 6.0, moderate: 8.0, high: 9.0, very_high: 10.0 },
  default: { low: 4.5, moderate: 6.0, high: 7.5, very_high: 9.0 },
}

export function normalizeSportKey(sport?: string): string {
  const s = (sport || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
  if (s.includes('muscul') || s.includes('academia') || s.includes('strength') || s.includes('powerlifting') || s.includes('bodybuilding')) return 'musculacao'
  if (s.includes('corrida') || s.includes('run') || s.includes('atletismo')) return 'corrida'
  if (s.includes('cicl') || s.includes('bike') || s.includes('spinning')) return 'ciclismo'
  if (s.includes('crossfit')) return 'crossfit'
  if (s.includes('natac') || s.includes('swim')) return 'natacao'
  if (s.includes('futebol') || s.includes('soccer')) return 'futebol'
  if (s.includes('basquete') || s.includes('basket')) return 'basquete'
  if (s.includes('tenis')) return 'tenis'
  if (s.includes('luta') || s.includes('boxe') || s.includes('jiu') || s.includes('muay') || s.includes('mma')) return 'lutas'
  if (s.includes('caminh') || s.includes('walk')) return 'caminhada'
  if (s.includes('yoga') || s.includes('pilates') || s.includes('mobil')) return 'yoga'
  if (s.includes('hiit') || s.includes('funcional')) return 'hiit'
  if (s.includes('volei') || s.includes('volley')) return 'volei'
  if (s.includes('handebol')) return 'handebol'
  return 'default'
}

export function estimateMet(sport?: string, intensity: Intensity = 'moderate'): number {
  const key = normalizeSportKey(sport)
  const row = MET_TABLE[key] ?? MET_TABLE.default
  return row[intensity] ?? row.moderate
}

export interface EquationValidation {
  valid: boolean
  errors: string[]
}

/** Validação rigorosa das entradas fisiológicas e de unidades. */
export function validateAthleteInput(input: Partial<AthleteInput>): EquationValidation {
  const errors: string[] = []
  if (input.age === undefined || !Number.isFinite(input.age) || input.age < 12 || input.age > 100) {
    errors.push('Idade deve estar entre 12 e 100 anos.')
  }
  if (input.sex !== 'male' && input.sex !== 'female') {
    errors.push('Sexo fisiológico deve ser masculino ou feminino.')
  }
  if (input.heightCm === undefined || !Number.isFinite(input.heightCm) || input.heightCm < 120 || input.heightCm > 230) {
    errors.push('Altura deve estar entre 120 e 230 cm.')
  }
  if (input.weightKg === undefined || !Number.isFinite(input.weightKg) || input.weightKg < 30 || input.weightKg > 350) {
    errors.push('Peso deve estar entre 30 e 350 kg.')
  }
  if (input.bodyFatPct !== undefined && input.bodyFatPct !== null) {
    if (!Number.isFinite(input.bodyFatPct) || input.bodyFatPct < 3 || input.bodyFatPct > 65) {
      errors.push('Percentual de gordura deve estar entre 3% e 65%.')
    }
  }
  if (input.leanMassKg !== undefined && input.leanMassKg !== null) {
    if (!Number.isFinite(input.leanMassKg) || input.leanMassKg <= 10 || input.leanMassKg >= (input.weightKg ?? 100) * 1.02) {
      errors.push('Massa magra informada é inconsistente com o peso corporal.')
    }
  }
  if (input.weeklyWorkouts === undefined || !Number.isInteger(input.weeklyWorkouts) || input.weeklyWorkouts < 0 || input.weeklyWorkouts > 21) {
    errors.push('Quantidade de treinos semanais deve ser um inteiro entre 0 e 21.')
  }
  if (
    input.avgWorkoutDurationMin === undefined ||
    !Number.isFinite(input.avgWorkoutDurationMin) ||
    input.avgWorkoutDurationMin < 0 ||
    input.avgWorkoutDurationMin > 360
  ) {
    errors.push('Duração média dos treinos deve estar entre 0 e 360 minutos.')
  }
  return { valid: errors.length === 0, errors }
}

export function calcMifflinStJeor(sex: 'male' | 'female', weightKg: number, heightCm: number, age: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age
  return sex === 'male' ? base + 5 : base - 161
}

export function calcCunningham(leanMassKg: number): number {
  return 500 + 22 * leanMassKg
}

export function classifyBmi(bmi: number, age: number): { category: string; note: string } {
  if (age < 18) {
    return {
      category: 'Interpretação por curva etária necessária',
      note: 'Para menores de 18 anos, o IMC deve ser interpretado por percentis de crescimento (OMS/CDC), não por pontos de corte de adultos.',
    }
  }
  let category = ''
  if (bmi < 18.5) category = 'Abaixo do peso (baixo peso)'
  else if (bmi < 25) category = 'Eutrofia (faixa de peso saudável)'
  else if (bmi < 30) category = 'Sobrepeso'
  else category = 'Obesidade'
  const note =
    'O IMC não diferencia massa muscular de gordura: atletas com alta massa magra podem apresentar IMC elevado mesmo com baixo percentual de gordura.'
  return { category, note }
}

interface ObjectiveStrategy {
  adjustmentPct: number
  proteinPerKg: number
  fatPerKg: number
  minCarbsPerKg: number
  rationale: string
}

const OBJECTIVE_STRATEGIES: Record<Objective, ObjectiveStrategy> = {
  hypertrophy: { adjustmentPct: 10, proteinPerKg: 2.0, fatPerKg: 0.9, minCarbsPerKg: 3.5, rationale: 'Superávit moderado (~+10%, faixa segura de 5–15%) maximiza síntese proteica com mínimo ganho de gordura (ISSN; Aragon et al. 2017). Proteína de 2,0 g/kg fica no platô de resposta ao treino de força (Morton et al. 2018).' },
  muscle_gain: { adjustmentPct: 12, proteinPerKg: 2.0, fatPerKg: 0.9, minCarbsPerKg: 3.5, rationale: 'Superávit leve a moderado (~+12%) focado em ganho de massa muscular com proteína de 2,0 g/kg (ISSN 2017; Morton et al. 2018).' },
  weight_loss: { adjustmentPct: -16, proteinPerKg: 2.3, fatPerKg: 0.8, minCarbsPerKg: 2.0, rationale: 'Déficit moderado (-16%, nunca extremo) preserva massa magra; proteína elevada (2,3 g/kg) favorece saciedade e retenção muscular em déficit (Helms et al. 2014; Longland et al. 2016).' },
  definition: { adjustmentPct: -14, proteinPerKg: 2.3, fatPerKg: 0.8, minCarbsPerKg: 2.5, rationale: 'Déficit controlado (-14%) com proteína de 2,3 g/kg e carboidratos suficientes para manter a intensidade do treino (ISSN 2017; ACSM 2016).' },
  maintenance: { adjustmentPct: 0, proteinPerKg: 1.8, fatPerKg: 1.0, minCarbsPerKg: 3.0, rationale: 'Equilíbrio calórico com distribuição balanceada para recuperação e desempenho.' },
  endurance: { adjustmentPct: 5, proteinPerKg: 1.6, fatPerKg: 0.95, minCarbsPerKg: 5.0, rationale: 'Carboidratos são prioridade (5–7 g/kg conforme volume) para reposição de glicogênio em esportes de resistência (ACSM/AND/DC 2016); proteína de 1,6 g/kg atende à recuperação (Morton et al. 2018).' },
  performance: { adjustmentPct: 6, proteinPerKg: 1.8, fatPerKg: 1.0, minCarbsPerKg: 4.8, rationale: 'Disponibilidade energética elevada e carboidratos ~4,8–6 g/kg para sustentar volume e intensidade de treino (ACSM 2016; ISSN 2017).' },
  recomposition: { adjustmentPct: -5, proteinPerKg: 2.3, fatPerKg: 0.9, minCarbsPerKg: 2.8, rationale: 'Leve déficit (-5%) combinado a proteína elevada (2,3 g/kg) e treino de força favorece recomposição corporal (Aragon et al. 2017; Helms et al. 2014).' },
}

export const EVIDENCE_REFERENCES: string[] = [
  'Mifflin MD, St Jeor ST, et al. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr. 1990;51(2):241-247.',
  'Cunningham JJ. A reanalysis of the factors influencing basal metabolic rate in normal adults. Am J Clin Nutr. 1980;33(11):2372-2374.',
  'Jäger R, et al. International Society of Sports Nutrition Position Stand: Protein and exercise. J Int Soc Sports Nutr. 2017;14:20.',
  'Morton RW, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. Br J Sports Med. 2018;52(6):376-384.',
  'Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. J Int Soc Sports Nutr. 2014;11:20.',
  'Longland TM, et al. Higher compared with lower dietary protein during an energy deficit combined with intense exercise promotes greater lean mass gain and fat mass loss. Am J Clin Nutr. 2016;103(3):738-746.',
  'Schoenfeld BJ, Aragon AA. How much protein can the body use in a single meal for muscle-building? Implications for daily protein distribution. J Int Soc Sports Nutr. 2018;15:10.',
  'Thomas DT, Erdman KA, Burke LM. Position of the Academy of Nutrition and Dietetics, Dietitians of Canada, and the American College of Sports Medicine: Nutrition and Athletic Performance. Med Sci Sports Exerc. 2016;48(3):543-568.',
  'Aragon AA, et al. International Society of Sports Nutrition Position Stand: Diets and body composition. J Int Soc Sports Nutr. 2017;14:16.',
  'Mountjoy M, et al. 2023 IOC consensus statement on relative energy deficiency in sport (REDs). Br J Sports Med. 2023;57(17):1073-1097.',
  'World Health Organization. Guideline: Carbohydrate intake for adults and children. Geneva: WHO; 2023.',
  'National Academies of Sciences, Engineering, and Medicine. Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids. 2005.',
]

const CRITICAL_CLINICAL_CONDITIONS = new Set([
  'diabetes',
  'kidney_disease',
  'cardiovascular',
  'liver_disease',
  'cancer',
  'other_clinical',
])

export function calculateNutrition(input: AthleteInput): NutritionResult {
  const warnings: WarningItem[] = []
  const explanations: string[] = []
  const clinicalFlags: string[] = []

  if (input.age < 18) {
    clinicalFlags.push('MINOR')
    warnings.push({
      code: 'MINOR_NO_DEFICIT',
      severity: 'critical',
      title: 'Atleta menor de idade — sem prescrição de restrição energética',
      message:
        'Para menores de 18 anos, não são gerados déficits calóricos nem dietas para emagrecimento. Estas estimativas são apenas referências educacionais e exigem acompanhamento de nutricionista e pediatra.',
    })
  }

  if (input.pregnant) {
    clinicalFlags.push('PREGNANCY')
    warnings.push({
      code: 'PREGNANCY_CLINICAL',
      severity: 'critical',
      title: 'Gestação — acompanhamento especializado obrigatório',
      message:
        'Não produzimos prescrição alimentar para gestantes. As necessidades calóricas variam por trimestre e estado clínico. Consulte nutricionista obstétrico e médico.',
    })
  }

  if (input.eatingDisorderHistory) {
    clinicalFlags.push('EATING_DISORDER_HISTORY')
    warnings.push({
      code: 'TA_HISTORY',
      severity: 'critical',
      title: 'Histórico de transtorno alimentar — proteção clínica ativa',
      message:
        'Prescrições automáticas de restrição calórica são bloqueadas em segurança. Recomendamos acompanhamento com nutricionista e psicólogo/médico especializados em comportamento alimentar.',
    })
  }

  const conditions = input.healthConditions ?? []
  if (conditions.some((c) => CRITICAL_CLINICAL_CONDITIONS.has(c))) {
    clinicalFlags.push('CLINICAL_CONDITION')
    warnings.push({
      code: 'CLINICAL_CONDITION',
      severity: 'warning',
      title: 'Condição clínica informada — orientação não substitui prescrição clínica',
      message:
        'Sua condição de saúde exige avaliação individualizada. Não geramos dietas terapêuticas; procure um nutricionista clínico ou médico antes de alterar sua dieta.',
    })
  } else if (conditions.length > 0) {
    warnings.push({
      code: 'HEALTH_CONDITIONS_INFO',
      severity: 'info',
      title: 'Atenção às condições de saúde informadas',
      message:
        'Se você usa medicações contínuas ou apresenta sintomas, valide estas metas com um nutricionista (CRN) ou médico.',
    })
  }

  // 1. Massa magra: NUNCA inventada quando ausente.
  let leanMassKg: number | null = null
  let leanMassSource: NutritionResult['leanMassSource'] = 'not_available'
  let fatMassKg: number | null = null
  if (typeof input.leanMassKg === 'number' && input.leanMassKg > 0 && input.leanMassKg < input.weightKg) {
    leanMassKg = input.leanMassKg
    leanMassSource = 'informed'
    fatMassKg = Math.max(0, input.weightKg - leanMassKg)
  } else if (typeof input.bodyFatPct === 'number' && input.bodyFatPct >= 3 && input.bodyFatPct <= 65) {
    fatMassKg = (input.weightKg * input.bodyFatPct) / 100
    leanMassKg = input.weightKg - fatMassKg
    leanMassSource = 'from_body_fat'
  }

  // 2. TMB — seleção e validação do método
  const mifflin = calcMifflinStJeor(input.sex, input.weightKg, input.heightCm, input.age)
  let bmr = round0(mifflin)
  let bmrMethod: NutritionResult['bmrMethod'] = 'Mifflin-St Jeor'
  let bmrFormula =
    input.sex === 'male'
      ? `TMB = 10 × ${round1(input.weightKg)} + 6,25 × ${round1(input.heightCm)} − 5 × ${input.age} + 5`
      : `TMB = 10 × ${round1(input.weightKg)} + 6,25 × ${round1(input.heightCm)} − 5 × ${input.age} − 161`
  let bmrExplanation =
    'Equação de Mifflin-St Jeor (1990), reconhecida como a mais precisa estimativa populacional de TMB quando não há medição de massa magra por DXA. TMB é energia em repouso, NÃO o gasto diário total.'

  let cunninghamBmr: number | null = null
  if (leanMassKg !== null) {
    const c = calcCunningham(leanMassKg)
    cunninghamBmr = round0(c)
    if (c >= mifflin * 0.7 && c <= mifflin * 1.4) {
      bmr = round0(c)
      bmrMethod = 'Cunningham'
      bmrFormula = `TMB = 500 + 22 × ${round1(leanMassKg)}`
      bmrExplanation = `Equação de Cunningham (1980) selecionada por haver massa livre de gordura confiável (${round1(leanMassKg)} kg — ${
        leanMassSource === 'informed' ? 'informada diretamente' : 'calculada a partir do % de gordura informado'
      }). A TMB por Mifflin-St Jeor seria ${round0(mifflin)} kcal.`
    } else {
      warnings.push({
        code: 'CUNNINGHAM_REJECTED_PLAUSIBILITY',
        severity: 'info',
        title: 'Equação de Cunningham descartada por plausibilidade fisiológica',
        message: `A estimativa de Cunningham (${cunninghamBmr} kcal) divergiu excessivamente de Mifflin-St Jeor (${round0(mifflin)} kcal) para estes dados. Adotamos Mifflin-St Jeor; verifique se o % de gordura informado está correto.`,
      })
    }
  }

  // 3. Gasto de exercício (líquido de 1 MET para não duplicar metabolismo basal)
  const met = estimateMet(input.sport, input.intensity)
  const minutesPerSession = input.avgWorkoutDurationMin
  const sessionsPerDay = input.weeklyWorkouts / 7
  const kcalPerMinGross = (met * 3.5 * input.weightKg) / 200
  const exerciseGrossDaily = kcalPerMinGross * minutesPerSession * sessionsPerDay
  const exerciseNetDaily = ((met - 1) * 3.5 * input.weightKg * minutesPerSession * sessionsPerDay) / 200

  const lifestyleFactor = LIFESTYLE_PAL[input.nonExerciseActivity] ?? 1.3
  const nonExerciseTdee = bmr * lifestyleFactor
  const tdee = nonExerciseTdee + exerciseNetDaily
  const tdeeRounded = round0(tdee)
  const tdeeMethod = `PAL estilo de vida (${lifestyleFactor.toFixed(2)}) + Exercício líquido MET (${met} MET − 1 MET de repouso, ${input.weeklyWorkouts} treinos/sem × ${minutesPerSession} min)`
  explanations.push(
    `Gasto energético diário total (TDEE) estimado em ${tdeeRounded} kcal/dia: TMB (${bmr} kcal) × fator de atividade fora do treino (${lifestyleFactor}) + gasto líquido dos treinos (~${round0(exerciseNetDaily)} kcal/dia em média). O gasto de treino NÃO é somado duas vezes.`,
  )

  // 4. Estratégia do objetivo + segurança
  const strategy = OBJECTIVE_STRATEGIES[input.objective]
  let adjustmentPct = strategy.adjustmentPct

  // Ajustes por estado corporal e segurança
  if ((input.objective === 'weight_loss' || input.objective === 'definition') && input.bodyFatPct != null) {
    const leanThreshold = input.sex === 'male' ? 12 : 20
    if (input.bodyFatPct < leanThreshold && adjustmentPct < -10) {
      adjustmentPct = -10
      warnings.push({
        code: 'LEAN_ATHLETE_DEFICIT_CAP',
        severity: 'info',
        title: 'Déficit atenuado para proteger massa magra',
        message: 'Seu percentual de gordura já é baixo. Reduzimos o déficit para -10% a fim de reduzir perda muscular e risco de baixa disponibilidade energética.',
      })
    }
  }

  if (input.objective === 'endurance' && input.experienceLevel === 'beginner') {
    adjustmentPct = Math.min(adjustmentPct, 3)
  }

  const isPrescriptionBlocked = input.age < 18 || Boolean(input.pregnant) || Boolean(input.eatingDisorderHistory)
  const prescriptionAllowed = !isPrescriptionBlocked

  if (!prescriptionAllowed) {
    adjustmentPct = 0 // Sem prescrição de ganho/perda para situações de risco
  }

  let targetCalories = tdee * (1 + adjustmentPct / 100)

  // Piso calórico de segurança para adultos
  const minFloor = input.sex === 'female' ? Math.max(1200, bmr * 0.9) : Math.max(1500, bmr * 0.95)
  if (prescriptionAllowed && targetCalories < minFloor) {
    targetCalories = minFloor
    warnings.push({
      code: 'CALORIE_FLOOR_APPLIED',
      severity: 'warning',
      title: 'Proteção contra restrição energética excessiva aplicada',
      message: `A meta calculada ficou abaixo do piso seguro. Ajustamos para o mínimo seguro (~${round0(minFloor)} kcal). Déficits agressivos aumentam risco de perda muscular e lesões.`,
    })
  }

  targetCalories = round0(targetCalories)

  // 5. Macronutrientes (g/kg e gramas) com garantias fisiológicas
  let proteinPerKg = strategy.proteinPerKg
  if (input.age < 18) proteinPerKg = Math.min(proteinPerKg, 1.6)
  if (input.age >= 65) proteinPerKg = Math.max(proteinPerKg, 1.6)
  // Atletas magros em déficit energético: faixa de 2,3–2,4 g/kg preserva massa magra
  // (Helms et al., JISSN 2014; Longland et al., AJCN 2016). O teto global de 2,4 g/kg é aplicado adiante.
  if ((input.objective === 'weight_loss' || input.objective === 'definition') && input.bodyFatPct != null) {
    const leanCutoff = input.sex === 'male' ? 15 : 23
    if (input.bodyFatPct <= leanCutoff) proteinPerKg = Math.min(2.4, Math.max(proteinPerKg, 2.4))
  }
  // Objetivo de resistência/performance com volume alto de treino: carboidratos sobem para 6 g/kg (ACSM 2016)
  let minCarbsPerKg = strategy.minCarbsPerKg
  const weeklyTrainingMin = input.weeklyWorkouts * input.avgWorkoutDurationMin
  if ((input.objective === 'endurance' || input.objective === 'performance') && weeklyTrainingMin >= 360) {
    minCarbsPerKg = Math.max(minCarbsPerKg, 6.0)
  }

  // Revisão de disponibilidade energética (Energy Availability - EA) quando FFM conhecida
  const exercisePerDayGross = exerciseGrossDaily
  let energyAvailability: number | null = null
  let energyAvailabilityStatus: NutritionResult['energyAvailabilityStatus'] = 'not_calculated'
  if (leanMassKg !== null && leanMassKg > 0) {
    energyAvailability = round1((targetCalories - exercisePerDayGross) / leanMassKg)
    if (energyAvailability < 30) {
      energyAvailabilityStatus = 'low'
    } else if (energyAvailability < 45) {
      energyAvailabilityStatus = 'suboptimal'
    } else {
      energyAvailabilityStatus = 'adequate'
    }

    if (energyAvailability < 30 && prescriptionAllowed) {
      // Baixa disponibilidade energética detectada: elevar meta para alcançar >= 33 kcal/kg FFM (margem segura)
      const minTargetForEA = exercisePerDayGross + 33 * leanMassKg
      if (minTargetForEA > targetCalories) {
        warnings.push({
          code: 'LOW_ENERGY_AVAILABILITY_CORRECTED',
          severity: 'critical',
          title: 'Risco de Baixa Disponibilidade Energética (RED-S) corrigido na meta',
          message: `A meta inicial resultaria em disponibilidade energética de ~${energyAvailability} kcal/kg de massa magra/dia (risco quando <30). Elevamos a meta para proteger saúde óssea, hormonal e imunológica. Considere avaliação com nutricionista esportivo.`,
        })
        targetCalories = round0(minTargetForEA)
      }
      energyAvailability = round1((targetCalories - exercisePerDayGross) / leanMassKg)
      energyAvailabilityStatus = energyAvailability < 45 ? 'suboptimal' : 'adequate'
    } else if (energyAvailability < 45 && energyAvailability >= 30) {
      warnings.push({
        code: 'EA_SUBOPTIMAL',
        severity: 'warning',
        title: 'Disponibilidade energética em zona subótima',
        message: `Estimativa de EA em ~${energyAvailability} kcal/kg de massa magra/dia. Pelo consenso do COI (Mountjoy et al., BJSM 2023), a faixa adequada é >=45 kcal/kg de massa magra/dia; entre 30 e 45 é considerada subótima/reduzida. Monitore fadiga, sono, humor e desempenho. É uma estimativa sobre MLG conhecida e gasto de treino estimado — não é medição clínica direta.`,
      })
    }
  }

  // Proteção adicional: nunca deixar EA < 30 após ajuste de arredondamento
  if (energyAvailability !== null && energyAvailability < 30 && prescriptionAllowed) {
    targetCalories = round0(exercisePerDayGross + 30 * leanMassKg!)
  }

  const maxProteinG = input.weightKg * 2.4
  const proteinG = round0(Math.min(proteinPerKg * input.weightKg, maxProteinG))
  const minFatPerKg = 0.7 // limite inferior saudável para hormônios esteroides (~20% kcal mínimo)
  const maxFatPerKg = 1.4
  let fatG = round0(Math.max(minFatPerKg, strategy.fatPerKg) * input.weightKg)

  // Ajuste para atingir carboidratos mínimos da modalidade objetivo sem comprometer gordura mínima
  const minCarbsG = minCarbsPerKg * input.weightKg
  let carbsKcalAvail = targetCalories - (proteinG * 4 + fatG * 9)
  if (carbsKcalAvail / 4 < minCarbsG) {
    const targetCarbsG = round0(minCarbsG)
    let neededFatKcal = targetCalories - proteinG * 4 - targetCarbsG * 4
    const neededFatG = round0(neededFatKcal / 9)
    if (neededFatG >= minFatPerKg * input.weightKg * 0.95 && neededFatG <= maxFatPerKg * input.weightKg) {
      fatG = neededFatG
      carbsKcalAvail = targetCalories - (proteinG * 4 + fatG * 9)
      warnings.push({
        code: 'CARB_PRIORITY_ADJUSTMENT',
        severity: 'info',
        title: 'Carboidratos priorizados para a modalidade',
        message: `Ajustamos a gordura para ${fatG} g a fim de garantir ~${minCarbsPerKg} g/kg de carboidratos recomendados para seu objetivo (${input.objective}).`,
      })
    }
  }

  // Gramas de carboidrato derivadas do saldo calórico -> consistência matemática
  let carbsG = Math.max(0, round0(carbsKcalAvail / 4))

  // Garantir que macros não fiquem abaixo de 20% kcal de gordura (saúde endócrina)
  let macroCalories = proteinG * 4 + carbsG * 4 + fatG * 9
  const fatPctRaw = (fatG * 9) / macroCalories
  if (fatPctRaw < 0.2 && targetCalories > 1000) {
    const fatFloorG = round0((targetCalories * 0.2) / 9)
    if (fatFloorG <= maxFatPerKg * input.weightKg * 1.15) {
      fatG = fatFloorG
      carbsG = Math.max(0, round0((targetCalories - proteinG * 4 - fatG * 9) / 4))
    } else {
      warnings.push({
        code: 'HIGH_PROTEIN_RATIO',
        severity: 'info',
        title: 'Distribuição proteica elevada',
        message: 'Para atingir a meta calórica baixa, a proporção de proteína ficou alta. Monitoramos segurança calórica, mas recomendamos validação individual.',
      })
    }
  }

  macroCalories = proteinG * 4 + carbsG * 4 + fatG * 9
  const roundingDeltaKcal = macroCalories - targetCalories

  // Se a diferença de arredondamento passar de 2 kcal, corrigir carbs
  if (Math.abs(roundingDeltaKcal) > 2) {
    carbsG = Math.max(0, carbsG - Math.round(roundingDeltaKcal / 4))
    macroCalories = proteinG * 4 + carbsG * 4 + fatG * 9
  }

  const pct = (kcal: number) => (macroCalories > 0 ? round1((kcal / macroCalories) * 100) : 0)

  // Fibras: piso de 25 g/dia para adultos (WHO 2023) combinado à DRI de 14 g por 1.000 kcal
  const fiberFloor = input.age >= 18 ? 25 : 20
  const fiberG = Math.min(50, Math.max(fiberFloor, round0((targetCalories / 1000) * 14)))

  // 6. IMC
  const heightM = input.heightCm / 100
  const bmi = round1(input.weightKg / (heightM * heightM))
  const bmiInfo = classifyBmi(bmi, input.age)

  // 7. Hidratação contextual (clima + suor no treino)
  const climate: Climate = input.climate ?? 'temperate'
  const baseHydrationMl = input.weightKg * (climate === 'temperate' ? 35 : climate === 'hot' ? 38 : 40)
  const baseSweatPerHour = climate === 'temperate' ? 500 : climate === 'hot' ? 650 : 750
  const intensitySweatFactor: Record<Intensity, number> = { low: 0.8, moderate: 1.0, high: 1.2, very_high: 1.4 }
  const sessionSweatMl = (baseSweatPerHour * (intensitySweatFactor[input.intensity] ?? 1)) * (minutesPerSession / 60)
  const waterTrainingDayMl = round0((baseHydrationMl + sessionSweatMl) / 50) * 50
  const waterRestDayMl = round0((baseHydrationMl * (climate === 'temperate' ? 1 : 1.05)) / 50) * 50
  const waterDailyAvgMl = round0((waterRestDayMl + ((waterTrainingDayMl - waterRestDayMl) * input.weeklyWorkouts) / 7) / 50) * 50
  explanations.push(
    `Hidratação estimada com base em ${climate === 'temperate' ? '35 ml/kg (clima temperado)' : '38–40 ml/kg (clima quente)'} + reposição de suor de treino (~${round0(sessionSweatMl)} ml por sessão nesta intensidade/clima). Não existe meta universal única: taxas individuais de suor variam. Monitore a cor da urina (amarelo-claro indica boa hidratação).`,
  )

  // 8. Distribuição por refeições
  const mealDistribution = distributeMeals({
    calories: macroCalories,
    proteinG,
    carbsG,
    fatG,
    mealsPerDay: input.mealsPerDay,
    desiredMeals: input.desiredMeals,
    workoutTimes: input.workoutTimes ?? [],
  })

  explanations.push(
    `Distribuição proteica: ~${round1(proteinG / Math.max(1, mealDistribution.length))} g por refeição em ${mealDistribution.length} refeições (referência de ~0,4 g/kg por refeição; Schoenfeld & Aragon, JISSN 2018).`,
  )
  if (input.bodyFatPct == null) {
    explanations.push('Percentual de gordura não foi informado: massa magra exata e disponibilidade energética não foram presumidos (não inventamos dados corporais ausentes).')
  }

  explanations.push(strategy.rationale)
  explanations.push(
    'Consistência calórica: 1 g de proteína = 4 kcal, 1 g de carboidrato = 4 kcal, 1 g de gordura = 9 kcal (fatores de Atwater). Fibras estão incluídas nos carboidratos totais na rotulagem brasileira, com aporte energético fermentativo médio (~2 kcal/g) embutido na aproximação de Atwater; por isso os percentuais são calculados sobre as calorias totais dos macronutrientes (4/4/9) para que somem exatamente 100%.',
  )
  explanations.push('Todas as metas são estimativas fundamentadas em equações populacionais e devem ser reavaliadas a cada 2–4 semanas conforme a evolução real de peso e medidas.')

  return {
    bmr,
    bmrMethod,
    bmrFormula,
    mifflinBmr: round0(mifflin),
    cunninghamBmr,
    bmrExplanation,
    lifestyleFactor,
    tdee: tdeeRounded,
    tdeeMethod,
    exerciseKcalGrossPerDay: round0(exerciseGrossDaily),
    exerciseKcalNetPerDay: round0(exerciseNetDaily),
    exerciseIncludedInFactor: false,
    nonExerciseTdee: round0(nonExerciseTdee),
    goalAdjustmentPct: prescriptionAllowed ? round1(((targetCalories - tdeeRounded) / tdeeRounded) * 100) : 0,
    goalAdjustmentKcal: round0(targetCalories - tdeeRounded),
    targetCalories,
    macroCalories,
    roundingDeltaKcal: macroCalories - targetCalories,
    bmi,
    bmiCategory: bmiInfo.category,
    bmiNote: bmiInfo.note,
    leanMassKg: leanMassKg !== null ? round1(leanMassKg) : null,
    leanMassSource,
    fatMassKg: fatMassKg !== null ? round1(fatMassKg) : null,
    energyAvailability,
    energyAvailabilityStatus,
    waterDailyAvgMl,
    waterTrainingDayMl,
    waterRestDayMl,
    fiberG,
    macros: {
      protein: { grams: proteinG, perKg: Math.round((proteinG / input.weightKg) * 100) / 100, kcal: proteinG * 4, pct: pct(proteinG * 4) },
      carbs: { grams: carbsG, perKg: Math.round((carbsG / input.weightKg) * 100) / 100, kcal: carbsG * 4, pct: pct(carbsG * 4) },
      fat: { grams: fatG, perKg: Math.round((fatG / input.weightKg) * 100) / 100, kcal: fatG * 9, pct: pct(fatG * 9) },
    },
    mealDistribution,
    prescriptionAllowed,
    clinicalFlags,
    warnings,
    explanations,
    evidenceReferences: EVIDENCE_REFERENCES,
  }
}

/**
 * Distribui macronutrientes por refeição garantindo que a SOMA das refeições
 * seja EXATAMENTE igual aos totais diários (método dos maiores restos).
 */
export function distributeMeals(params: {
  calories: number
  proteinG: number
  carbsG: number
  fatG: number
  mealsPerDay: number
  desiredMeals?: MealType[]
  workoutTimes?: string[]
}): MealSlotTarget[] {
  const { calories, proteinG, carbsG, fatG, mealsPerDay, workoutTimes = [] } = params

  let slots: MealType[]
  if (params.desiredMeals && params.desiredMeals.length > 0) {
    slots = params.desiredMeals.slice(0, 8)
  } else {
    const hasPre = workoutTimes.length > 0
    const hasPost = hasPre && workoutTimes.length > 0
    const catalogByCount: Record<number, MealType[]> = {
      2: ['lunch', 'dinner'],
      3: ['breakfast', 'lunch', 'dinner'],
      4: ['breakfast', 'lunch', 'afternoon_snack', 'dinner'],
      5: hasPre
        ? ['breakfast', 'lunch', 'pre_workout', 'post_workout', 'dinner']
        : ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner'],
      6: ['breakfast', 'morning_snack', 'lunch', hasPre ? 'pre_workout' : 'afternoon_snack', hasPre ? 'post_workout' : 'dinner', hasPre ? 'dinner' : 'supper'],
    }
    const base = catalogByCount[Math.max(2, Math.min(6, mealsPerDay))] ?? catalogByCount[4]
    slots = base.slice(0, 6)
    // Garantir distinção de labels únicos no fallback 6 refeições
    slots = Array.from(new Set(slots))
    while (slots.length < Math.min(6, Math.max(2, mealsPerDay))) {
      const candidate = MEAL_TYPES.map((m) => m.value).find((m) => !slots.includes(m))
      if (!candidate) break
      slots.push(candidate)
    }
  }

  // Pesos base por tipo de refeição
  const weightFor = (m: MealType) => {
    switch (m) {
      case 'breakfast': return { cal: 1.0, p: 1.1, c: 1.05, f: 1.1 }
      case 'morning_snack': return { cal: 0.55, p: 0.8, c: 0.8, f: 0.5 }
      case 'lunch': return { cal: 1.35, p: 1.25, c: 1.3, f: 1.2 }
      case 'pre_workout': return { cal: 0.8, p: 0.8, c: 1.45, f: 0.5 }
      case 'post_workout': return { cal: 0.95, p: 1.35, c: 1.35, f: 0.6 }
      case 'afternoon_snack': return { cal: 0.65, p: 0.9, c: 0.85, f: 0.7 }
      case 'dinner': return { cal: 1.2, p: 1.25, c: 1.1, f: 1.2 }
      case 'supper': return { cal: 0.5, p: 0.85, c: 0.45, f: 0.7 }
    }
  }

  const rawWeights = slots.map((s) => ({ ...weightFor(s), key: s }))
  const sumW = (k: 'cal' | 'p' | 'c' | 'f') => rawWeights.reduce((acc, r) => acc + r[k], 0)
  const sumCalW = sumW('cal')
  const sumPW = sumW('p')
  const sumCW = sumW('c')
  const sumFW = sumW('f')

  // Alocação por maiores restos para garantir soma exata
  const allocate = (total: number, key: 'cal' | 'p' | 'c' | 'f', denom: number) => {
    const exact = rawWeights.map((w) => (total * w[key]) / denom)
    const floors = exact.map(Math.floor)
    let remaining = Math.round(total - floors.reduce((a, b) => a + b, 0))
    const order = exact
      .map((v, i) => ({ i, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac)
    let k = 0
    while (remaining > 0 && order.length > 0) {
      floors[order[k % order.length].i]++
      remaining--
      k++
    }
    return floors
  }

  // Aloca macros por refeição e depois calcula kcal de cada refeição pela soma 4/4/9 para coerência
  const pAlloc = allocate(proteinG, 'p', sumPW)
  const cAlloc = allocate(carbsG, 'c', sumCW)
  const fAlloc = allocate(fatG, 'f', sumFW)
  void calories

  const labelMap = new Map(MEAL_TYPES.map((m) => [m.value, m.label]))
  return slots.map((mealType, i) => ({
    mealType,
    label: labelMap.get(mealType) ?? mealType,
    sharePct: round1(((pAlloc[i] * 4 + cAlloc[i] * 4 + fAlloc[i] * 9) / (proteinG * 4 + carbsG * 4 + fatG * 9 || 1)) * 100),
    calories: pAlloc[i] * 4 + cAlloc[i] * 4 + fAlloc[i] * 9,
    proteinG: pAlloc[i],
    carbsG: cAlloc[i],
    fatG: fAlloc[i],
  }))
}

/** Calcula macros de um alimento a partir dos valores por 100 g e quantidade em gramas. */
export function scaleNutrients(
  per100: {
    calories_100g: number | null
    protein_100g: number | null
    carbs_100g: number | null
    fat_100g: number | null
    saturated_fat_100g?: number | null
    fiber_100g?: number | null
    sugars_100g?: number | null
    sodium_mg_100g?: number | null
  },
  grams: number,
) {
  const factor = grams / 100
  const scaleOrNull = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v * factor * 10) / 10)
  const kcal = per100.calories_100g !== null && per100.calories_100g !== undefined
    ? per100.calories_100g
    : (per100.protein_100g ?? 0) * 4 + (per100.carbs_100g ?? 0) * 4 + (per100.fat_100g ?? 0) * 9
  return {
    calories: Math.round(kcal * factor * 10) / 10,
    protein: scaleOrNull(per100.protein_100g) ?? 0,
    carbs: scaleOrNull(per100.carbs_100g) ?? 0,
    fat: scaleOrNull(per100.fat_100g) ?? 0,
    saturatedFat: scaleOrNull(per100.saturated_fat_100g),
    fiber: scaleOrNull(per100.fiber_100g),
    sugars: scaleOrNull(per100.sugars_100g),
    sodiumMg: scaleOrNull(per100.sodium_mg_100g),
    completeMacros:
      per100.calories_100g != null &&
      per100.protein_100g != null &&
      per100.carbs_100g != null &&
      per100.fat_100g != null,
  }
}

export function sumNutrients(list: { calories: number; protein: number; carbs: number; fat: number; fiber?: number | null }[]) {
  let calories = 0, protein = 0, carbs = 0, fat = 0, fiber = 0
  for (const n of list) {
    calories += n.calories || 0
    protein += n.protein || 0
    carbs += n.carbs || 0
    fat += n.fat || 0
    fiber += n.fiber || 0
  }
  return {
    calories: Math.round(calories * 10) / 10,
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    fiber: Math.round(fiber * 10) / 10,
  }
}
