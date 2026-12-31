/**
 * NUTRIX — Acesso ao banco SQL (assíncrono, multi-backend).
 *
 *  - Local (padrão): SQLite persistente em data/nutrix.db via node:sqlite.
 *  - Produção gratuita persistente: Turso/libSQL quando TURSO_DATABASE_URL +
 *    TURSO_AUTH_TOKEN estão definidos (ver driver.ts).
 *
 * Todos os parâmetros usam placeholders (?) — imune a SQL Injection.
 * O esquema (26 tabelas), fontes e o catálogo verificado TACO/USDA são
 * inicializados/sincronizados automaticamente de forma idempotente no primeiro uso.
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { SCHEMA_SQL, SYNC_SCHEMA_SQL } from './schema'
import { TACO_SEED, USDA_SEED, type SeedFood } from './seed-foods'
import { LABEL_SEED } from './seed-branded'
import { BR_GENERIC_SEED } from './seed-br-generic'
import { EXPANDED_SEED } from './seed-expanded'
import { normalizeText } from '../nutrition/food-search'
import { createSqliteDriver, createTursoDriver, type DbDriver, type DbExecutor, type RunResult, type SqlArg, type Statement } from './driver'

export type { DbDriver, DbExecutor, RunResult, Statement }

export type SqlValue = SqlArg

export function param(v: unknown): SqlValue {
  if (v === undefined || v === null) return null
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') return v
  if (v instanceof Date) return v.toISOString()
  if (v instanceof Uint8Array) return v
  if (v instanceof ArrayBuffer) return new Uint8Array(v)
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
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

// ============================================================================
// Inicialização idempotente (esquema + migrações + fontes + catálogo verificado)
// ============================================================================

const DATA_DIR = process.env.NUTRIX_DATA_DIR || path.join(process.cwd(), 'data')

const SEED_SOURCES = [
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
    code: 'LABEL',
    name: 'Rótulos de fabricantes — industrializados e fast food',
    license: 'Informação nutricional obrigatória nos rótulos (RDC 429/2020 ANVISA) — dados públicos',
    url: null,
    attribution: 'Informação nutricional dos rótulos oficiais dos fabricantes (transcrição por 100 g/ml)',
    notes: 'Catálogo curado de energéticos, refrigerantes, salgadinhos, biscoitos, chocolates, fast food, embutidos, molhos, suplementos e bebidas alcoólicas populares no Brasil. Itens com a tag "industrializado" não entram no gerador automático de dietas.',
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

const INSERT_SEED_FOOD_SQL = `INSERT OR IGNORE INTO food_items
  (source_id, external_id, name, brand, international_name, category, calories_100g, protein_100g, carbs_100g, fat_100g,
   saturated_fat_100g, fiber_100g, sugars_100g, sodium_mg_100g, serving_size_g, serving_label, unit_weight_g,
   prep_state, country, budget_tier, allergens_json, tags_json, reference_label, search_text, verified)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BR', ?, ?, ?, ?, ?, 1)`

function seedFoodArgs(sourceId: number, f: SeedFood): SqlValue[] {
  const allergens = f.allergens ?? []
  const tags = f.tags ?? []
  const searchText = normalizeText(`${f.name} ${f.brand || ''} ${f.international_name || ''} ${f.category} ${tags.join(' ')}`)
  return params([
    sourceId,
    f.external_id,
    f.name,
    f.brand ?? null,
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
    f.budget_tier ?? (f.source === 'LABEL' ? 'medium' : 'medium'),
    jsonStr(allergens),
    jsonStr(tags),
    f.reference_label ?? (f.source === 'TACO' ? 'TACO (NEPA/UNICAMP)' : f.source === 'LABEL' ? 'Rótulo do fabricante' : 'USDA FoodData Central'),
    searchText,
  ])
}

async function syncSeedFoods(driver: DbDriver): Promise<void> {
  const srcRows = await driver.all<{ id: number; code: string }>(`SELECT id, code FROM food_sources WHERE code IN ('TACO', 'USDA', 'LABEL')`)
  const tacoId = Number(srcRows.find((r) => r.code === 'TACO')?.id || 0)
  const usdaId = Number(srcRows.find((r) => r.code === 'USDA')?.id || 0)
  const labelId = Number(srcRows.find((r) => r.code === 'LABEL')?.id || 0)
  if (!tacoId || !usdaId) return

  // Sincronização idempotente: insere apenas os alimentos que ainda não existem,
  // para que itens novos adicionados ao catálogo cheguem também a bancos já inicializados.
  const existing = await driver.all<{ source_id: number; external_id: string | null; name: string }>(
    `SELECT source_id, external_id, name FROM food_items WHERE owner_id IS NULL`,
  )
  const keyOf = (sourceId: number, f: SeedFood) => (f.external_id ? `e|${sourceId}|${f.external_id}` : `n|${sourceId}|${f.name}`)
  const seen = new Set(existing.map((r) => (r.external_id ? `e|${r.source_id}|${r.external_id}` : `n|${r.source_id}|${r.name}`)))

  const pending: { sourceId: number; food: SeedFood }[] = []
  for (const [sourceId, list] of [
    [tacoId, TACO_SEED],
    [usdaId, USDA_SEED],
    [usdaId, BR_GENERIC_SEED],
    [tacoId, EXPANDED_SEED.filter((f) => f.source === 'TACO')],
    [usdaId, EXPANDED_SEED.filter((f) => f.source === 'USDA')],
    [labelId, labelId ? LABEL_SEED : []],
  ] as [number, SeedFood[]][]) {
    for (const f of list) {
      const key = keyOf(sourceId, f)
      if (seen.has(key)) continue
      seen.add(key)
      pending.push({ sourceId, food: f })
    }
  }
  if (!pending.length) return

  // Inserções em lote (1 round-trip por bloco mesmo em banco remoto)
  const CHUNK = 40
  for (let i = 0; i < pending.length; i += CHUNK) {
    const chunk = pending.slice(i, i + CHUNK)
    const results = await driver.batch(chunk.map(({ sourceId, food }) => ({ sql: INSERT_SEED_FOOD_SQL, args: seedFoodArgs(sourceId, food) })))
    const portionStmts: Statement[] = []
    results.forEach((res, idx) => {
      if (res.changes <= 0 || !res.lastInsertRowid) return
      const f = chunk[idx].food
      const portions = f.portions?.length
        ? f.portions
        : f.unit_weight_g
          ? [{ label: '1 porção / unidade padrão', weight_g: f.unit_weight_g }]
          : []
      for (const p of portions) {
        portionStmts.push({
          sql: `INSERT INTO food_portions (food_id, label, weight_g, unit) VALUES (?, ?, ?, 'g')`,
          args: params([res.lastInsertRowid, p.label, p.weight_g]),
        })
      }
    })
    if (portionStmts.length) await driver.batch(portionStmts)
  }
}

async function initializeDatabase(driver: DbDriver): Promise<void> {
  if (driver.dialect === 'sqlite') {
    await driver.exec('PRAGMA journal_mode = WAL;')
    await driver.exec('PRAGMA foreign_keys = ON;')
    await driver.exec('PRAGMA busy_timeout = 5000;')
  } else {
    // libSQL/Turso: garante integridade referencial (cascata LGPD); ignorado se o servidor não permitir
    try {
      await driver.exec('PRAGMA foreign_keys = ON;')
    } catch {}
  }

  const hasUsers = await driver.get<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
  const freshSchema = !hasUsers
  if (freshSchema) await driver.exec(SCHEMA_SQL)
  // Tabelas de sincronização local-first: idempotentes e aplicadas também em bancos antigos.
  await driver.exec(SYNC_SCHEMA_SQL)

  // Migração idempotente de bancos antigos (coluna barcode em food_items)
  if (!freshSchema) {
    const cols = await driver.all<{ name: string }>(`SELECT name FROM pragma_table_info('food_items')`)
    const names = new Set(cols.map((c) => c.name))
    if (!names.has('barcode')) await driver.exec(`ALTER TABLE food_items ADD COLUMN barcode TEXT`)
    await driver.exec(`CREATE INDEX IF NOT EXISTS idx_food_items_barcode ON food_items(barcode)`)
    await driver.exec(
      `UPDATE food_items SET barcode = (SELECT barcode FROM food_barcodes b WHERE b.food_id = food_items.id LIMIT 1) WHERE barcode IS NULL AND EXISTS (SELECT 1 FROM food_barcodes b WHERE b.food_id = food_items.id)`,
    )
  }

  // Fontes de dados (upsert em lote)
  await driver.batch(
    SEED_SOURCES.map((s) => ({
      sql: `INSERT INTO food_sources (code, name, license, url, attribution, notes)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(code) DO UPDATE SET name=excluded.name, license=excluded.license, url=excluded.url, attribution=excluded.attribution, notes=excluded.notes`,
      args: params([s.code, s.name, s.license, s.url, s.attribution, s.notes]),
    })),
  )

  await syncSeedFoods(driver)
}

// ============================================================================
// Seleção do backend + singleton (sobrevive a hot reload em desenvolvimento)
// ============================================================================

declare global {
  // eslint-disable-next-line no-var
  var __nutrixDriver: DbDriver | undefined
  // eslint-disable-next-line no-var
  var __nutrixInit: Promise<DbDriver> | undefined
}

function createDriver(): DbDriver {
  const url = (process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || '').trim()
  if (url) {
    const token = (process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || '').trim()
    return createTursoDriver(url, token)
  }
  // SQLite local (node:sqlite)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite')
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const dbFile = path.join(DATA_DIR, 'nutrix.db')
  const db = new DatabaseSync(dbFile)
  return createSqliteDriver(db)
}

export function getDriver(): DbDriver {
  if (!globalThis.__nutrixDriver) globalThis.__nutrixDriver = createDriver()
  return globalThis.__nutrixDriver
}

/** Garante driver criado + esquema/seed inicializados (uma única vez por processo). */
export async function ensureDbReady(): Promise<DbDriver> {
  const driver = getDriver()
  if (!globalThis.__nutrixInit) {
    globalThis.__nutrixInit = initializeDatabase(driver)
      .then(() => driver)
      .catch((err) => {
        globalThis.__nutrixInit = undefined
        throw err
      })
  }
  return globalThis.__nutrixInit
}

export function dbBackend(): 'sqlite' | 'turso' {
  return getDriver().dialect
}

// ============================================================================
// API pública (assíncrona) usada por todo o backend
// ============================================================================

/** Executa uma função dentro de uma transação (SQLite local ou libSQL remoto). */
export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  const driver = await ensureDbReady()
  return driver.transaction(fn)
}

export async function queryAll<T = Record<string, unknown>>(sql: string, ...p: unknown[]): Promise<T[]> {
  const driver = await ensureDbReady()
  return driver.all<T>(sql, params(p))
}

export async function queryOne<T = Record<string, unknown>>(sql: string, ...p: unknown[]): Promise<T | undefined> {
  const driver = await ensureDbReady()
  return driver.get<T>(sql, params(p))
}

export async function runSql(sql: string, ...p: unknown[]): Promise<{ changes: number; lastInsertRowid: number }> {
  const driver = await ensureDbReady()
  return driver.run(sql, params(p))
}

/** Executa SQL de múltiplos comandos (DDL) — usado apenas em inicialização/migração. */
export async function execSql(sql: string): Promise<void> {
  const driver = await ensureDbReady()
  return driver.exec(sql)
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

export async function getGlobalFoods(): Promise<any[]> {
  const rows = await queryAll(
    `SELECT f.*, s.code as source_code, s.name as source_full_name
     FROM food_items f JOIN food_sources s ON s.id = f.source_id
     WHERE f.owner_id IS NULL
     ORDER BY f.verified DESC, f.name ASC`,
  )
  return rows.map((r: any) => mapFoodRow({ ...r, source_name: r.source_full_name }))
}
