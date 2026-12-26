/**
 * NUTRIX — Conexão e helpers do banco SQL (node:sqlite nativo do Node.js)
 * Banco persistente em data/nutrix.db, com WAL, chaves estrangeiras e transações.
 * Todos os parâmetros usam placeholders (?) — imune a SQL Injection.
 */

import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { SCHEMA_SQL } from './schema'
import { TACO_SEED, USDA_SEED, type SeedFood } from './seed-foods'
import { normalizeText } from '../nutrition/food-search'

// Evita ruído de ExperimentalWarning do node:sqlite no terminal sem esconder erros reais
process.removeAllListeners('warning')
process.on('warning', (warning) => {
  if (warning.name === 'ExperimentalWarning' && String(warning.message).includes('SQLite')) return
  console.warn(`[Node ${warning.name}]`, warning.message)
})

export type SqlValue = string | number | null | Uint8Array

export function param(v: unknown): SqlValue {
  if (v === undefined || v === null) return null
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') return v
  if (v instanceof Date) return v.toISOString()
  if (v instanceof Uint8Array || Buffer.isBuffer(v)) return v as Uint8Array
  return JSON.stringify(v)
}

export function params(list: unknown[]): SqlValue[] {
  return list.map(param)
}

export function jsonStr(v: unknown): string {
  return JSON.stringify(v ?? null)
}

export function parseJson<T>(s: unknown, fallback: T): T {
  if (s === null || s === undefined) return fallback
  try {
    return JSON.parse(String(s)) as T
  } catch {
    return fallback
  }
}

const DATA_DIR = process.env.NUTRIX_DATA_DIR || path.join(process.cwd(), 'data')

function migrateColumns(db: DatabaseSync) {
  const cols = db.prepare(`PRAGMA table_info(food_items)`).all() as any[]
  const names = new Set(cols.map((c) => c.name))
  if (!names.has('barcode')) {
    db.exec(`ALTER TABLE food_items ADD COLUMN barcode TEXT`)
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_food_items_barcode ON food_items(barcode)`)
  // Backfill a partir de food_barcodes quando ausente
  db.exec(`UPDATE food_items SET barcode = (SELECT barcode FROM food_barcodes b WHERE b.food_id = food_items.id LIMIT 1) WHERE barcode IS NULL AND EXISTS (SELECT 1 FROM food_barcodes b WHERE b.food_id = food_items.id)`)
}

function insertSeedFood(db: DatabaseSync, sourceId: number, f: SeedFood): boolean {
  // Idempotência explícita: o UNIQUE(source_id, external_id) não protege itens com external_id NULL
  const existing = f.external_id
    ? db.prepare(`SELECT id FROM food_items WHERE source_id = ? AND external_id = ?`).get(sourceId, f.external_id)
    : db.prepare(`SELECT id FROM food_items WHERE source_id = ? AND name = ?`).get(sourceId, f.name)
  if (existing) return false

  const allergens = f.allergens ?? []
  const tags = f.tags ?? []
  const searchText = normalizeText(`${f.name} ${f.international_name || ''} ${f.category} ${tags.join(' ')}`)
  const res = db
    .prepare(
      `INSERT OR IGNORE INTO food_items
      (source_id, external_id, name, international_name, category, calories_100g, protein_100g, carbs_100g, fat_100g,
       saturated_fat_100g, fiber_100g, sugars_100g, sodium_mg_100g, serving_size_g, serving_label, unit_weight_g,
       prep_state, country, budget_tier, allergens_json, tags_json, reference_label, search_text, verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BR', ?, ?, ?, ?, ?, 1)`,
    )
    .run(
      ...params([
        sourceId,
        f.external_id,
        f.name,
        f.international_name ?? null,
        f.category,
        f.calories_100g,
        f.protein_100g,
        f.carbs_100g,
        f.fat_100g,
        f.saturated_fat_100g ?? null,
        f.fiber_100g ?? null,
        f.sugars_100g ?? null,
        f.sodium_mg_100g ?? null,
        f.serving_size_g ?? f.unit_weight_g ?? 100,
        f.serving_label ?? '100 g',
        f.unit_weight_g ?? null,
        f.prep_state,
        f.budget_tier ?? 'medium',
        jsonStr(allergens),
        jsonStr(tags),
        f.reference_label ?? (f.source === 'TACO' ? 'TACO (NEPA/UNICAMP)' : 'USDA FoodData Central'),
        searchText,
      ]),
    )
  if (Number(res.changes) > 0) {
    const foodId = Number(res.lastInsertRowid)
    const insPortion = db.prepare(`INSERT INTO food_portions (food_id, label, weight_g, unit) VALUES (?, ?, ?, 'g')`)
    const portions = f.portions?.length
      ? f.portions
      : f.unit_weight_g
        ? [{ label: '1 porção / unidade padrão', weight_g: f.unit_weight_g }]
        : []
    for (const p of portions) {
      insPortion.run(...params([foodId, p.label, p.weight_g]))
    }
    return true
  }
  return false
}

function initDatabase(db: DatabaseSync) {
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA foreign_keys = ON;')
  db.exec('PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA_SQL)
  migrateColumns(db)

  const sources = [
    {
      code: 'TACO',
      name: 'TACO — Tabela Brasileira de Composição de Alimentos (NEPA/UNICAMP)',
      license: 'Tabela pública de referência acadêmica brasileira — citar NEPA/UNICAMP',
      url: 'https://www.nepa.unicamp.br/taco/',
      attribution: 'NEPA/UNICAMP — Tabela Brasileira de Composição de Alimentos (TACO)',
      notes: 'Alimentos brasileiros de referência. Importação adicional de planilhas oficiais via CSV disponível no Painel Admin.',
    },
    {
      code: 'TBCA',
      name: 'TBCA — Tabela Brasileira de Composição de Alimentos (USP)',
      license: 'Tabela de consulta acadêmica — respeitar termos do tbca.net.br',
      url: 'https://www.tbca.net.br/',
      attribution: 'USP / Laboratório de Análise Nutricional de Alimentos — TBCA',
      notes: 'A TBCA não oferece API REST pública gratuita oficial. Utilize o importador CSV oficial no Painel Admin para carregar os registros do seu download autorizado.',
    },
    {
      code: 'USDA',
      name: 'USDA FoodData Central',
      license: 'Domínio público dos EUA (U.S. Public Domain)',
      url: 'https://fdc.nal.usda.gov/',
      attribution: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central.',
      notes: 'Integração por API oficial no backend. DEMO_KEY funciona sem cadastro (limites estritos); USDA_API_KEY gratuita eleva para ~1.000 req/h.',
    },
    {
      code: 'OFF',
      name: 'Open Food Facts',
      license: 'Open Database License (ODbL) — conteúdo sob licença aberta',
      url: 'https://world.openfoodfacts.org/',
      attribution: 'Open Food Facts — banco de dados aberto de produtos alimentícios',
      notes: 'Integração gratuita e sem chave por API oficial. Produtos industrializados e busca por código de barras.',
    },
    {
      code: 'CUSTOM',
      name: 'Alimentos cadastrados por usuários',
      license: 'Fornecido pelo próprio usuário (rótulo ou fonte informada)',
      url: null,
      attribution: 'Cadastro próprio / informado pelo usuário no rótulo',
      notes: 'Alimentos personalizados são visíveis apenas ao seu dono.',
    },
  ]
  const insSrc = db.prepare(
    `INSERT INTO food_sources (code, name, license, url, attribution, notes)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET name=excluded.name, license=excluded.license, url=excluded.url, attribution=excluded.attribution, notes=excluded.notes`,
  )
  for (const s of sources) {
    insSrc.run(...params([s.code, s.name, s.license, s.url, s.attribution, s.notes]))
  }

  // Sincronização idempotente do seed: insere apenas os alimentos que ainda não existem,
  // para que itens novos adicionados ao catálogo cheguem também a bancos já inicializados.
  const tacoId = Number((db.prepare(`SELECT id FROM food_sources WHERE code='TACO'`).get() as { id: number }).id)
  const usdaId = Number((db.prepare(`SELECT id FROM food_sources WHERE code='USDA'`).get() as { id: number }).id)
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const f of TACO_SEED) insertSeedFood(db, tacoId, f)
    for (const f of USDA_SEED) insertSeedFood(db, usdaId, f)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __nutrixDb: DatabaseSync | undefined
}

export function getDb(): DatabaseSync {
  if (globalThis.__nutrixDb) return globalThis.__nutrixDb
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const dbFile = path.join(DATA_DIR, 'nutrix.db')
  const db = new DatabaseSync(dbFile)
  initDatabase(db)
  if (process.env.NODE_ENV !== 'production') {
    globalThis.__nutrixDb = db
  } else {
    globalThis.__nutrixDb = db
  }
  return db
}

/** Executa uma função dentro de uma transação SQL síncrona (sem awaits internos -> atômica no event loop). */
export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } catch (err) {
    try {
      db.exec('ROLLBACK')
    } catch {}
    throw err
  }
}

export function queryAll<T = Record<string, unknown>>(sql: string, ...p: unknown[]): T[] {
  const stmt = getDb().prepare(sql)
  return stmt.all(...params(p)) as unknown as T[]
}

export function queryOne<T = Record<string, unknown>>(sql: string, ...p: unknown[]): T | undefined {
  const stmt = getDb().prepare(sql)
  return stmt.get(...params(p)) as unknown as T | undefined
}

export function runSql(sql: string, ...p: unknown[]): { changes: number; lastInsertRowid: number } {
  const stmt = getDb().prepare(sql)
  const res = stmt.run(...params(p))
  return { changes: Number(res.changes), lastInsertRowid: Number(res.lastInsertRowid) }
}

// Fuso do aplicativo (padrão: Brasil) — helpers em src/lib/server/dates.ts.
// Em servidores UTC (ex.: Render) o "hoje" continuaria sendo o dia seguinte entre 21h e 24h
// no horário de Brasília; estes helpers eliminam essa divergência.
export { todayStr, dateStrOffset, nowTimeStr } from '../server/dates'

export function nowIso(): string {
  return new Date().toISOString()
}

export function randomId(): string {
  return crypto.randomUUID()
}

/** Converte linha crua de food_items para objeto FoodItem tipado com arrays JSON decodificados. */
export function mapFoodRow(r: any): any {
  if (!r) return null
  return {
    ...r,
    allergens: parseJson<string[]>(r.allergens_json, []),
    tags: parseJson<string[]>(r.tags_json, []),
    vitamins: r.vitamins_json ? parseJson<Record<string, number>>(r.vitamins_json, {}) : null,
    minerals: r.minerals_json ? parseJson<Record<string, number>>(r.minerals_json, {}) : null,
    source_code: r.source_code || 'CUSTOM',
    source_name: r.source_name || r.source_code || 'CUSTOM',
  }
}

export function getGlobalFoods(): any[] {
  return queryAll(
    `SELECT f.*, s.code as source_code, s.name as source_full_name
     FROM food_items f JOIN food_sources s ON s.id = f.source_id
     WHERE f.owner_id IS NULL
     ORDER BY f.verified DESC, f.name ASC`,
  ).map((r: any) => mapFoodRow({ ...r, source_name: r.source_full_name }))
}
