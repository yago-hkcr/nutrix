/**
 * Busca inteligente de alimentos:
 * - Remoção de acentos e normalização
 * - Sinônimos e nomes regionais brasileiros
 * - Tolerância a erros de digitação (distância de Levenshtein limitada)
 * - Consciência do estado de preparo (cru ≠ cozido ≠ assado ≠ frito)
 */

import type { FoodItem, PrepState } from './types'

export function normalizeText(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Sinônimos e nomes regionais (chaves normalizadas). */
export const SYNONYM_GROUPS: string[][] = [
  ['mandioca', 'aipim', 'macaxeira', 'mandioca cozida', 'aipim cozido'],
  ['pao frances', 'pao de sal', 'pao francês', 'pao careca', 'cacetinho'],
  ['peito de frango', 'file de frango', 'frango peito', 'peito frango'],
  ['feijao carioca', 'feijao', 'feijao cozido', 'feijao com caldo'],
  ['batata doce', 'batata doce cozida', 'batata doce assada'],
  ['morango', 'morangos'],
  ['banana', 'banana prata', 'banana nanica'],
  ['whey', 'whey protein', 'proteina whey', 'suplemento whey'],
  ['abobora', 'jerimum', 'moranga', 'abobora cabotia'],
  ['queijo minas', 'queijo minas frescal', 'minas frescal'],
  ['iogurte natural', 'iogurte', 'yogurt'],
  ['coca cola', 'refrigerante cola', 'refrigerante'],
  ['cafe', 'cafe preto', 'cafe sem acucar'],
  ['aveia', 'aveia em flocos', 'flocos de aveia'],
  ['tapioca', 'tapioca goma', 'goma de tapioca', 'beiju'],
  ['acai', 'acai na tigela', 'acai pure'],
]

const SYNONYM_MAP = new Map<string, string[]>()
for (const group of SYNONYM_GROUPS) {
  const normGroup = group.map(normalizeText)
  for (const term of normGroup) {
    const others = normGroup.filter((x) => x !== term)
    SYNONYM_MAP.set(term, [...(SYNONYM_MAP.get(term) ?? []), ...others])
  }
}

export function expandSynonyms(query: string): string[] {
  const nq = normalizeText(query)
  const set = new Set<string>([nq])
  const direct = SYNONYM_MAP.get(nq)
  if (direct) for (const d of direct) set.add(d)
  // Substituição parcial por sinônimo dentro da frase (ex: "aipim cozido" -> "mandioca cozido")
  for (const group of SYNONYM_GROUPS) {
    const normGroup = group.map(normalizeText)
    for (const term of normGroup) {
      if (term.length >= 4 && nq.includes(term)) {
        for (const alt of normGroup) {
          if (alt !== term && alt.length >= 4) {
            set.add(nq.replace(term, alt).replace(/\s+/g, ' ').trim())
          }
        }
      }
    }
  }
  return Array.from(set).filter(Boolean)
}

export function levenshtein(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0
  const al = a.length, bl = b.length
  if (Math.abs(al - bl) > maxDist) return maxDist + 1
  if (al === 0) return bl
  if (bl === 0) return al
  let prev = Array.from({ length: bl + 1 }, (_, i) => i)
  for (let i = 1; i <= al; i++) {
    const curr = [i]
    let rowMin = i
    for (let j = 1; j <= bl; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1
      const val = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
      curr.push(val)
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDist) return maxDist + 1
    prev = curr
  }
  return prev[bl]
}

export function tokenSimilarity(queryToken: string, targetToken: string): number {
  if (!queryToken || !targetToken) return 0
  if (queryToken === targetToken) return 1
  if (queryToken.length >= 4 && (targetToken.startsWith(queryToken) || queryToken.startsWith(targetToken))) return 0.92
  const maxD = queryToken.length >= 7 ? 2 : queryToken.length >= 4 ? 1 : 0
  if (maxD === 0) return 0
  const d = levenshtein(queryToken, targetToken, maxD)
  if (d <= maxD) return 1 - d / Math.max(queryToken.length, targetToken.length) - 0.08
  return 0
}

export function detectPrepQuery(query: string): PrepState | null {
  const nq = normalizeText(query)
  if (/\bcru(a|o)?\b/.test(nq)) return 'raw'
  if (/\bfrit[oa]\b/.test(nq)) return 'fried'
  if (/\bassad[oa]\b/.test(nq)) return 'baked'
  if (/\b(cozid[oa]|grelhad[oa])\b/.test(nq)) return 'cooked'
  return null
}

/**
 * Pontuação de similaridade de uma consulta contra um alimento.
 * Retorna score 0..100+.
 */
export function scoreFoodMatch(query: string, food: Pick<FoodItem, 'name' | 'international_name' | 'brand' | 'prep_state'> & Partial<FoodItem>, options?: { targetPrep?: string | null }): number {
  const nq = normalizeText(query)
  if (!nq) return 0
  const targetPrep = options?.targetPrep ?? detectPrepQuery(query)
  const normalizedName = normalizeText(food.name)
  const candidates = expandSynonyms(query)
  let best = 0

  for (const q of candidates) {
    let score = 0
    if (normalizedName === q) score = 100
    else if (normalizedName.startsWith(q)) score = 85
    else if (normalizedName.includes(q)) score = 75
    else {
      // Match por tokens com tolerância a erro
      const qt = q.split(' ').filter((t) => t.length > 1 && !['de', 'da', 'do', 'com', 'sem', 'em', 'para'].includes(t))
      const nt = normalizedName.split(' ').filter(Boolean)
      if (qt.length === 0) continue
      let sumBest = 0
      for (const token of qt) {
        let tokenBest = 0
        for (const tt of nt) tokenBest = Math.max(tokenBest, tokenSimilarity(token, tt))
        sumBest += tokenBest
      }
      score = (sumBest / qt.length) * 65
    }

    // Bônus por termo explícito de preparo no nome (grelhado vs cozido vs assado)
    const origNq = normalizeText(query)
    const prepTerms = ['grelhad', 'cozid', 'assad', 'frit', 'cru']
    for (const pt of prepTerms) {
      if (origNq.includes(pt) && normalizedName.includes(pt)) score += 12
      else if (pt !== 'cru' && origNq.includes(pt) && !normalizedName.includes(pt) && (pt === 'grelhad' || pt === 'assad')) score -= 6
    }

    // Bônus por nome internacional ou marca
    if (food.international_name && normalizeText(food.international_name).includes(q)) score = Math.max(score, 70)
    if (food.brand && normalizeText(food.brand).includes(q)) score = Math.max(score, 65)

    // Estado de preparo: separar cru de cozido/assado/frito
    const fp = String(food.prep_state || '')
    if (targetPrep) {
      const prepEquiv: Record<string, string[]> = {
        raw: ['raw'],
        cooked: ['cooked', 'prepared'],
        baked: ['baked', 'cooked'],
        fried: ['fried'],
      }
      const ok = (prepEquiv[targetPrep] ?? []).includes(fp)
      score += ok ? 20 : -28
    } else {
      // Penalizar fritura quando a consulta genérica não pede fritura? Não penalizar — apenas preferir preparo básico cozido/cru no desempate
      if (fp === 'cooked' || fp === 'raw') score += 2
    }

    best = Math.max(best, score)
  }
  return best
}

export function searchLocalFoods(query: string, items: FoodItem[], limit = 30): FoodItem[] {
  const nq = normalizeText(query)
  if (!nq) return items.slice(0, limit)
  const isNumericBarcode = /^\d{6,14}$/.test(nq.replace(/\s/g, ''))
  if (isNumericBarcode) {
    const digits = nq.replace(/\D/g, '')
    return items.filter((f) => (f.barcode || '').replace(/\D/g, '').includes(digits)).slice(0, limit)
  }
  return items
    .map((food) => ({ food, score: scoreFoodMatch(nq, food) }))
    .filter((x) => x.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.food)
}
