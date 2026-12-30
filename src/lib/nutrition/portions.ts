/**
 * Porções caseiras (medidas usuais) — utilitários puros para transformar rótulos como
 * "1 colher de sopa (15 g)" ou "3 biscoitos (30 g)" em unidades contáveis:
 *   unidade: "colher de sopa" · gramasPorUnidade: 15
 * Assim o usuário pode adicionar o alimento tanto por gramas quanto por colheres, fatias,
 * unidades, copos, doses etc. — em qualquer alimento e em qualquer tela de quantidade.
 */

import { normalizeText } from './food-search'

export interface PortionLike {
  label: string
  weight_g: number
}

export interface PortionFoodLike {
  id?: number | null
  name?: string | null
  category?: string | null
  unit_weight_g?: number | null
  serving_size_g?: number | null
  serving_label?: string | null
  prep_state?: string | null
}

export interface PortionOption {
  key: string
  /** rótulo original da porção (ex.: "1 colher de sopa cheia") */
  rawLabel: string
  /** nome da unidade no singular (ex.: "colher de sopa cheia") */
  unitLabel: string
  /** gramas por 1 unidade (ex.: 25) */
  gramsPerUnit: number
  /** quantidade da porção original (ex.: 1, 3, 4) */
  baseQty: number
  /** gramas da porção original */
  weight_g: number
  source: 'db' | 'label' | 'inferred' | 'fallback'
}

// Chaves normalizadas (sem acento, minúsculas) → unidade no singular
const SINGULAR: Record<string, string> = {
  colheres: 'colher',
  fatias: 'fatia',
  unidades: 'unidade',
  copos: 'copo',
  xicaras: 'xícara',
  conchas: 'concha',
  escumadeiras: 'escumadeira',
  potes: 'pote',
  latas: 'lata',
  garrafas: 'garrafa',
  pacotes: 'pacote',
  pedacos: 'pedaço',
  folhas: 'folha',
  dentes: 'dente',
  ramos: 'ramo',
  pitadas: 'pitada',
  saches: 'sachê',
  doses: 'dose',
  scoops: 'scoop',
  tabletes: 'tablete',
  barras: 'barra',
  bolas: 'bola',
  biscoitos: 'biscoito',
  ovos: 'ovo',
  postas: 'posta',
  files: 'filé',
  paes: 'pão',
  bolinhos: 'bolinho',
  casquinhas: 'casquinha',
  pegadores: 'pegador',
  colheradas: 'colherada',
  tiras: 'tira',
  rodelas: 'rodela',
  cubos: 'cubo',
  graos: 'grão',
  amendoas: 'amêndoa',
  castanhas: 'castanha',
  nozes: 'noz',
  porcoes: 'porção',
}

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

/**
 * Interpreta um rótulo de porção: "1 colher de sopa cheia" (25 g) →
 * { qty: 1, unitLabel: "colher de sopa cheia", gramsPerUnit: 25 }.
 * "4 colheres de sopa (porção comum)" (100 g) → { qty: 4, unitLabel: "colher de sopa", gramsPerUnit: 25 }.
 * Retorna null para rótulos que não são medidas contáveis (ex.: "100 g", "1 porção / unidade padrão").
 */
export function parsePortionLabel(label: string, weightG: number): { qty: number; unitLabel: string; gramsPerUnit: number } | null {
  const raw = String(label || '').trim()
  if (!raw || !(Number(weightG) > 0)) return null
  // Rótulo automático genérico ("1 porção / unidade padrão") não descreve uma medida real
  if (/por[cç][aã]o\s*\/\s*unidade\s+padr/i.test(raw)) return null
  const noParen = raw.replace(/\([^)]*\)\s*$/g, '').trim()
  const m = noParen.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/)
  const qty = m ? Number(m[1].replace(',', '.')) : 1
  let name = (m ? m[2] : noParen).trim().toLowerCase()
  if (!name || !(qty > 0)) return null
  // "100 g" / "200 ml" não são medidas caseiras
  if (/^(g|gr|gramas?|ml|mililitros?|l|litros?|kg|quilos?)$/.test(name)) return null
  const words = name.split(/\s+/).filter(Boolean)
  const firstNorm = normalizeText(words[0])
  if (SINGULAR[firstNorm]) words[0] = SINGULAR[firstNorm]
  name = words.join(' ').replace(/\s+/g, ' ').trim()
  // Remove qualificadores de tamanho: "colher de sopa cheia" → "colher de sopa"; "escumadeira média" → "escumadeira"
  name = name.replace(/\b(cheia|cheio|m[eé]dia|m[eé]dio|grande|pequena|pequeno|padr[aã]o|rasa|raso|nivelada|nivelado)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (!name || name.length > 42) return null
  const gramsPerUnit = Math.round((Number(weightG) / qty) * 100) / 100
  if (!(gramsPerUnit > 0)) return null
  return { qty, unitLabel: capitalize(name), gramsPerUnit }
}

const KEYWORD_PORTIONS: { match: RegExp; options: [string, number][] }[] = [
  { match: /\b(azeite|oleo)\b/, options: [['colher de sopa', 13], ['colher de chá', 4]] },
  { match: /\b(acucar|adocante|mel)\b/, options: [['colher de sopa', 12], ['colher de chá', 4]] },
  { match: /\b(farinha|aveia|fuba|polvilho|amido|maizena|chia|linsaca|farelo)\b/, options: [['colher de sopa', 10], ['xícara de chá', 80]] },
  { match: /\b(manteiga|margarina|requeijao|cream cheese|homus|pasta de amendoim|tahine)\b/, options: [['colher de sopa', 15], ['colher de chá', 5]] },
  { match: /\b(queijo ralado|parmesao)\b/, options: [['colher de sopa', 10]] },
  { match: /\b(queijo)\b/, options: [['fatia', 20]] },
  { match: /\b(leite em po|achocolatado em po|cafe em po|nescau|toddy)\b/, options: [['colher de sopa', 10], ['colher de chá', 4]] },
  { match: /\b(leite|suco|agua|refrigerante|cha|cafe|bebida|isotonico|energetico|achocolatado liquido|vitamina)\b/, options: [['copo', 200], ['xícara de chá', 150]] },
  { match: /\b(arroz|feijao|lentilha|grao de bico|quinoa|farofa|tapioca)/, options: [['colher de servir', 60], ['escumadeira', 80], ['colher de sopa', 25]] },
  { match: /\b(macarrao|espaguete|talharim|lasanha|nhoque)\b/, options: [['pegador', 100], ['colher de servir', 60]] },
  { match: /\b(pao|torrada|bisnaga|baguete)\b/, options: [['fatia', 25], ['unidade', 50]] },
  { match: /\b(ovo)\b/, options: [['unidade', 50]] },
  { match: /\b(banana|maca|laranja|pera|manga|abacaxi|kiwi|maracuja|goiaba|mamao|ameixa|pessego|tangerina|limao)\b/, options: [['unidade', 120]] },
  { match: /\b(carne|frango|peixe|file|bife|patinho|alcatra|coxao|tilapia|salmao|sardinha|atum|linguica|salsicha|hamburguer)\b/, options: [['porção', 100], ['filé', 120]] },
  { match: /\b(salada|alface|rucula|couve|brocolis|cenoura|abobrinha|tomate|legume|verdura|repolho|beterraba|chuchu|abobora)\b/, options: [['porção', 100]] },
  { match: /\b(whey|suplemento|creatina|maltodextrina|hipercalorico)\b/, options: [['dose', 30]] },
  { match: /\b(castanha|amendoa|noz|amendoim|pistache|avela)\b/, options: [['punhado', 30]] },
  { match: /\b(sorvete|acai)\b/, options: [['bola', 60]] },
  { match: /\b(bolo|torta|pizza|lasanha|escondidinho)\b/, options: [['fatia', 100]] },
]

/** Sugere porções caseiras típicas para um alimento sem porções cadastradas. */
function inferPortionOptions(food: PortionFoodLike): PortionOption[] {
  const nn = normalizeText(`${food.name || ''}`)
  const out: PortionOption[] = []
  const push = (unitLabel: string, grams: number, rawLabel?: string) => {
    if (!(grams > 0)) return
    out.push({
      key: `${normalizeText(unitLabel)}|${grams}`,
      rawLabel: rawLabel || `1 ${unitLabel}`,
      unitLabel: capitalize(unitLabel),
      gramsPerUnit: grams,
      baseQty: 1,
      weight_g: grams,
      source: 'inferred',
    })
  }
  // "pão de queijo" é contado por unidade (não por fatia)
  if (nn.includes('pao de queijo')) {
    push('unidade', 25)
    return out
  }
  // "pão de queijo" não é pão fatiado
  const skipBread = nn.includes('pao de queijo')
  for (const rule of KEYWORD_PORTIONS) {
    if (skipBread && /pao/.test(rule.match.source)) continue
    if (rule.match.test(nn)) {
      for (const [unit, grams] of rule.options) push(unit, grams)
      break
    }
  }
  return out
}

/**
 * Monta a lista final de opções de porção para um alimento:
 * 1) porções reais do banco (interpretadas em unidade + gramas);
 * 2) se não houver, o rótulo de porção do alimento ("1 fatia (25 g)");
 * 3) se não houver, medidas caseiras típicas pela categoria/nome;
 * 4) por fim, uma porção padrão (peso da unidade/serving ou 100 g).
 */
export function buildPortionOptions(portions: PortionLike[] | null | undefined, food?: PortionFoodLike | null): PortionOption[] {
  const f = food || {}
  const out: PortionOption[] = []
  const seen = new Set<string>()
  const add = (opt: PortionOption) => {
    if (!(opt.gramsPerUnit > 0)) return
    const dedupe = `${normalizeText(opt.unitLabel)}|${Math.round(opt.gramsPerUnit * 10) / 10}`
    if (seen.has(dedupe)) return
    seen.add(dedupe)
    out.push(opt)
  }

  for (const p of portions || []) {
    const parsed = parsePortionLabel(p.label, p.weight_g)
    if (!parsed) continue
    add({
      key: `${normalizeText(parsed.unitLabel)}|${parsed.gramsPerUnit}`,
      rawLabel: p.label,
      unitLabel: parsed.unitLabel,
      gramsPerUnit: parsed.gramsPerUnit,
      baseQty: parsed.qty,
      weight_g: Number(p.weight_g),
      source: 'db',
    })
  }

  if (out.length === 0 && f.serving_label && f.serving_size_g) {
    const parsed = parsePortionLabel(f.serving_label, f.serving_size_g)
    if (parsed) {
      add({
        key: `${normalizeText(parsed.unitLabel)}|${parsed.gramsPerUnit}`,
        rawLabel: f.serving_label,
        unitLabel: parsed.unitLabel,
        gramsPerUnit: parsed.gramsPerUnit,
        baseQty: parsed.qty,
        weight_g: Number(f.serving_size_g),
        source: 'label',
      })
    }
  }

  if (out.length === 0) {
    for (const opt of inferPortionOptions(f)) add(opt)
  }

  if (out.length === 0) {
    const fallbackGrams = Number(f.unit_weight_g) > 0 ? Number(f.unit_weight_g) : Number(f.serving_size_g) > 0 ? Number(f.serving_size_g) : 100
    const isUnit = Number(f.unit_weight_g) > 0
    add({
      key: `${isUnit ? 'unidade' : 'porcao'}|${fallbackGrams}`,
      rawLabel: isUnit ? `1 unidade (${fallbackGrams} g)` : `1 porção (${fallbackGrams} g)`,
      unitLabel: isUnit ? 'Unidade' : 'Porção',
      gramsPerUnit: fallbackGrams,
      baseQty: 1,
      weight_g: fallbackGrams,
      source: 'fallback',
    })
  }

  // Unidades simples primeiro (colher/fatia/unidade), depois medidas grandes
  return out.slice(0, 8)
}

/** Plural aproximado da primeira palavra de uma unidade ("colher de sopa" → "colheres de sopa"). */
export function pluralizeUnit(unitLabel: string): string {
  const words = String(unitLabel || '').split(/\s+/)
  if (!words[0]) return unitLabel
  const w = words[0]
  const lower = normalizeText(w)
  let plural = w
  if (/(ao|aes)$/.test(lower)) plural = w.slice(0, -2) + 'ães'
  else if (lower.endsWith('r') || lower.endsWith('z')) plural = w + 'es'
  else if (lower.endsWith('m')) plural = w.slice(0, -1) + 'ns'
  else if (lower.endsWith('l')) plural = w.slice(0, -1) + 'is'
  else if (lower.endsWith('s')) plural = w
  else if (/[aeiou]$/.test(lower)) plural = w + 's'
  else plural = w + 's'
  // "colher de sopa" → "colheres de sopa"; "colher de chá" → "colheres de chá"
  words[0] = plural
  return words.join(' ')
}
