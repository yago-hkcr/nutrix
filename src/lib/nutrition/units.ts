/**
 * Conversões de unidades — precisas e testadas
 */

export const KG_PER_LB = 0.45359237
export const CM_PER_INCH = 2.54
export const ML_PER_FLOZ = 29.5735295625
export const G_PER_OZ = 28.349523125
export const KCAL_PER_KJ = 0.2390057361

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB
}

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB
}

export function inchesToCm(inches: number): number {
  return inches * CM_PER_INCH
}

export function cmToInches(cm: number): number {
  return cm / CM_PER_INCH
}

export function feetInchesToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_INCH
}

export function ozToGrams(oz: number): number {
  return oz * G_PER_OZ
}

export function flOzToMl(floz: number): number {
  return floz * ML_PER_FLOZ
}

export function kJToKcal(kj: number): number {
  return kj * KCAL_PER_KJ
}

export function mlToCups(ml: number): number {
  return ml / 240
}

/**
 * Converte uma quantidade expressa numa unidade de consumo para gramas.
 */
export function quantityToGrams(quantity: number, unit: string, unitWeightG?: number | null, servingSizeG?: number | null): number {
  const u = unit.toLowerCase().trim()
  if (u === 'g' || u === 'grama' || u === 'gramas') return quantity
  if (u === 'kg' || u === 'quilo') return quantity * 1000
  if (u === 'mg') return quantity / 1000
  if (u === 'ml') return quantity // densidade ~1 g/ml para água/bebidas líquidas (documentado)
  if (u === 'l' || u === 'litro') return quantity * 1000
  if (u === 'oz') return ozToGrams(quantity)
  if (u === 'lb') return quantity / KG_PER_LB
  if (u === 'porcao' || u === 'porção' || u === 'serving') return quantity * (servingSizeG ?? unitWeightG ?? 100)
  if (u === 'colher_sopa' || u === 'colher de sopa') return quantity * 15
  if (u === 'colher_cha' || u === 'colher de chá') return quantity * 5
  if (u === 'xicara' || u === 'xícara') return quantity * 160
  // Unidades contáveis (unidade, fatia, filé, ovo, banana...)
  if (unitWeightG && unitWeightG > 0) return quantity * unitWeightG
  return quantity * (servingSizeG ?? 100)
}
