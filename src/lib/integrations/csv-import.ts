/**
 * Importador real de CSV para tabelas brasileiras oficiais (TACO / TBCA).
 * Permite importar exportações oficiais de nepa.unicamp.br/taco ou tbca.net.br
 * sem depender de APIs inexistentes e sem inventar valores.
 */

import { upsertFoodRecord } from '../db/food-repo'
import { logSync } from '../db/food-repo'

function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

function toNumBR(v: string | undefined): number | null {
  if (v === undefined || v === null) return null
  const s = String(v).trim().replace(/\s/g, '')
  if (!s || s === '-' || s === 'NA' || s === 'Tr' || s.toLowerCase() === 'nulo') return 0
  // Formato brasileiro: 1.234,56
  let normalized = s
  if (s.includes(',') && s.includes('.')) normalized = s.replace(/\./g, '').replace(',', '.')
  else if (s.includes(',')) normalized = s.replace(',', '.')
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

export async function importFoodCsv(csvText: string, sourceCode: 'TACO' | 'TBCA' | 'CUSTOM', triggeredBy = 'admin') {
  const started = Date.now()
  if (!csvText || csvText.length > 20_000_000) {
    throw new Error('Arquivo CSV vazio ou acima do limite de 20 MB.')
  }
  const lines = csvText.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) throw new Error('CSV deve conter cabeçalho e pelo menos uma linha de dados.')

  // Detectar delimitador
  const delims = [';', '\t', ',']
  let delimiter = ','
  let bestCount = 0
  for (const d of delims) {
    const c = (lines[0].match(new RegExp(d === '\t' ? '\t' : `\\${d}`, 'g')) || []).length
    if (c > bestCount) {
      bestCount = c
      delimiter = d
    }
  }

  const header = parseCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  const findCol = (candidates: string[]) => header.findIndex((h) => candidates.some((c) => h.includes(c)))

  const colName = findCol(['nome', 'alimento', 'descricao', 'description', 'name'])
  const colKcal = findCol(['energia (kcal)', 'energia(kcal)', 'kcal', 'caloria', 'energy'])
  const colProt = findCol(['proteina', 'protein'])
  const colCarb = findCol(['carboidrato', 'carbo', 'carbohydrate'])
  const colFat = findCol(['lipid', 'gordura', 'fat'])
  const colFiber = findCol(['fibra', 'fiber'])
  const colSodium = findCol(['sodio', 'sodium'])
  const colSatFat = findCol(['sat', 'saturada'])
  const colPrep = findCol(['preparo', 'estado', 'preparation'])
  const colCat = findCol(['categoria', 'grupo', 'category'])
  const colBrand = findCol(['marca', 'brand'])

  if (colName === -1 || colKcal === -1 || colProt === -1 || colCarb === -1 || colFat === -1) {
    throw new Error(
      'Cabeçalho do CSV não reconhecido. São necessárias colunas de Nome/Alimento, Energia (kcal), Proteína, Carboidrato e Gordura/Lipídios.',
    )
  }

  let imported = 0
  let skipped = 0
  const errors: string[] = []

  for (let i = 1; i < Math.min(lines.length, 25000); i++) {
    const cols = parseCsvLine(lines[i], delimiter)
    const name = (cols[colName] || '').trim()
    const kcal = toNumBR(cols[colKcal])
    if (!name || kcal === null) {
      skipped++
      continue
    }
    const prepRaw = colPrep >= 0 ? String(cols[colPrep] || '').toLowerCase() : name.toLowerCase()
    let prepState = 'unknown'
    if (prepRaw.includes('cru')) prepState = 'raw'
    else if (prepRaw.includes('frit')) prepState = 'fried'
    else if (prepRaw.includes('assad')) prepState = 'baked'
    else if (prepRaw.includes('cozid') || prepRaw.includes('grelhad')) prepState = 'cooked'
    else prepState = 'prepared'

    try {
      await upsertFoodRecord({
        sourceCode,
        externalId: `${sourceCode}-CSV-${i}-${name.slice(0, 40)}`,
        name,
        category: colCat >= 0 ? (cols[colCat] || 'other') : 'other',
        brand: colBrand >= 0 ? cols[colBrand] || null : null,
        calories_100g: kcal,
        protein_100g: toNumBR(cols[colProt]),
        carbs_100g: toNumBR(cols[colCarb]),
        fat_100g: toNumBR(cols[colFat]),
        fiber_100g: colFiber >= 0 ? toNumBR(cols[colFiber]) : null,
        sodium_mg_100g: colSodium >= 0 ? toNumBR(cols[colSodium]) : null,
        saturated_fat_100g: colSatFat >= 0 ? toNumBR(cols[colSatFat]) : null,
        prep_state: prepState,
        country: 'BR',
        reference_label: `${sourceCode} — importação CSV oficial`,
        ownerId: sourceCode === 'CUSTOM' ? null : null,
        verified: 1,
      })
      imported++
    } catch (e) {
      skipped++
      if (errors.length < 5) errors.push(`Linha ${i + 1}: ${String(e).slice(0, 80)}`)
    }
  }

  await logSync({
    source: sourceCode,
    operation: 'csv_import',
    query: `Importação manual CSV (${lines.length - 1} linhas)`,
    status: 'ok',
    itemsSynced: imported,
    durationMs: Date.now() - started,
    triggeredBy,
  })

  return { imported, skipped, errors }
}
