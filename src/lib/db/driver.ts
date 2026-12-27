/**
 * NUTRIX — Camada de driver do banco (assíncrona, dois backends):
 *
 *  1. SQLite local via `node:sqlite` (padrão em desenvolvimento/testes: data/nutrix.db)
 *  2. Turso / libSQL remoto (produção com persistência gratuita): ativado quando
 *     `TURSO_DATABASE_URL` (libsql://...) e `TURSO_AUTH_TOKEN` estão definidos.
 *
 * A API é a mesma nos dois casos, então todo o restante do código fala apenas
 * com `client.ts` (queryAll / queryOne / runSql / withTransaction).
 */

import type { DatabaseSync } from 'node:sqlite'

export type SqlArg = string | number | null | Uint8Array

export interface RunResult {
  changes: number
  lastInsertRowid: number
}

export interface DbExecutor {
  all<T = any>(sql: string, args?: SqlArg[]): Promise<T[]>
  get<T = any>(sql: string, args?: SqlArg[]): Promise<T | undefined>
  run(sql: string, args?: SqlArg[]): Promise<RunResult>
  exec(sql: string): Promise<void>
}

export interface Statement {
  sql: string
  args?: SqlArg[]
}

export interface DbDriver extends DbExecutor {
  dialect: 'sqlite' | 'turso'
  batch(stmts: Statement[]): Promise<RunResult[]>
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>
}

/** Divide um SQL com múltiplos comandos em statements individuais (respeita aspas simples/duplas). */
export function splitSqlStatements(sql: string): string[] {
  const out: string[] = []
  let cur = ''
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    cur += ch
    if (ch === ';' && !inSingle && !inDouble) {
      const stmt = cur.trim()
      if (stmt && stmt !== ';') out.push(stmt)
      cur = ''
    }
  }
  const tail = cur.trim()
  if (tail) out.push(tail)
  return out
}

// ============================================================================
// Driver 1 — SQLite local (node:sqlite)
// ============================================================================

class SqliteDriver implements DbDriver {
  readonly dialect = 'sqlite' as const
  private db: DatabaseSync
  private txChain: Promise<unknown> = Promise.resolve()

  constructor(db: DatabaseSync) {
    this.db = db
  }

  async all<T = any>(sql: string, args: SqlArg[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...args) as unknown as T[]
  }

  async get<T = any>(sql: string, args: SqlArg[] = []): Promise<T | undefined> {
    return this.db.prepare(sql).get(...args) as unknown as T | undefined
  }

  async run(sql: string, args: SqlArg[] = []): Promise<RunResult> {
    const res = this.db.prepare(sql).run(...args)
    return { changes: Number(res.changes), lastInsertRowid: Number(res.lastInsertRowid) }
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql)
  }

  async batch(stmts: Statement[]): Promise<RunResult[]> {
    if (!stmts.length) return []
    return this.transaction(async (tx) => {
      const out: RunResult[] = []
      for (const s of stmts) out.push(await tx.run(s.sql, s.args ?? []))
      return out
    })
  }

  /**
   * Transações são serializadas em fila: enquanto uma transação assíncrona roda,
   * nenhuma outra inicia no mesmo processo (evita "cannot start a transaction within a transaction").
   */
  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const exec: DbExecutor = {
      all: (sql, args = []) => this.all(sql, args),
      get: (sql, args = []) => this.get(sql, args),
      run: (sql, args = []) => this.run(sql, args),
      exec: (sql) => this.exec(sql),
    }
    const runTx = async (): Promise<T> => {
      this.db.exec('BEGIN IMMEDIATE')
      try {
        const result = await fn(exec)
        this.db.exec('COMMIT')
        return result
      } catch (err) {
        try {
          this.db.exec('ROLLBACK')
        } catch {}
        throw err
      }
    }
    const result = this.txChain.then(runTx, runTx)
    this.txChain = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }
}

export function createSqliteDriver(db: DatabaseSync): DbDriver {
  return new SqliteDriver(db)
}

// ============================================================================
// Driver 2 — Turso / libSQL remoto (@libsql/client)
// ============================================================================

type LibsqlResultSet = {
  columns: string[]
  rows: ArrayLike<ArrayLike<unknown>> & Iterable<ArrayLike<unknown>>
  rowsAffected?: number | bigint
  lastInsertRowid?: number | bigint
}

function mapLibsqlRows<T>(res: LibsqlResultSet): T[] {
  const cols = res.columns || []
  const out: T[] = []
  for (const row of Array.from(res.rows)) {
    const obj: Record<string, unknown> = {}
    for (let i = 0; i < cols.length; i++) {
      let v: unknown = row[i]
      // BLOBs chegam como ArrayBuffer; normaliza para Uint8Array (mesmo formato do node:sqlite)
      if (v instanceof ArrayBuffer) v = new Uint8Array(v)
      obj[cols[i]] = v
    }
    out.push(obj as T)
  }
  return out
}

class TursoDriver implements DbDriver {
  readonly dialect = 'turso' as const
  private client: any

  constructor(client: any) {
    this.client = client
  }

  async all<T = any>(sql: string, args: SqlArg[] = []): Promise<T[]> {
    const res = (await this.client.execute({ sql, args })) as LibsqlResultSet
    return mapLibsqlRows<T>(res)
  }

  async get<T = any>(sql: string, args: SqlArg[] = []): Promise<T | undefined> {
    const rows = await this.all<T>(sql, args)
    return rows[0]
  }

  async run(sql: string, args: SqlArg[] = []): Promise<RunResult> {
    const res = (await this.client.execute({ sql, args })) as LibsqlResultSet
    return { changes: Number(res.rowsAffected ?? 0), lastInsertRowid: Number(res.lastInsertRowid ?? 0) }
  }

  async exec(sql: string): Promise<void> {
    const stmts = splitSqlStatements(sql)
    if (!stmts.length) return
    await this.client.batch(
      stmts.map((s) => ({ sql: s, args: [] })),
      'write',
    )
  }

  async batch(stmts: Statement[]): Promise<RunResult[]> {
    if (!stmts.length) return []
    const results = (await this.client.batch(
      stmts.map((s) => ({ sql: s.sql, args: s.args ?? [] })),
      'write',
    )) as LibsqlResultSet[]
    return results.map((r) => ({ changes: Number(r.rowsAffected ?? 0), lastInsertRowid: Number(r.lastInsertRowid ?? 0) }))
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const tx = await this.client.transaction('write')
    const exec: DbExecutor = {
      all: async (sql, args = []) => mapLibsqlRows<any>(await tx.execute({ sql, args })),
      get: async (sql, args = []) => {
        const rows = mapLibsqlRows<any>(await tx.execute({ sql, args }))
        return rows[0]
      },
      run: async (sql, args = []) => {
        const r = (await tx.execute({ sql, args })) as LibsqlResultSet
        return { changes: Number(r.rowsAffected ?? 0), lastInsertRowid: Number(r.lastInsertRowid ?? 0) }
      },
      exec: async (sql) => {
        for (const s of splitSqlStatements(sql)) await tx.execute(s)
      },
    }
    try {
      const result = await fn(exec)
      await tx.commit()
      return result
    } catch (err) {
      try {
        await tx.rollback()
      } catch {}
      throw err
    }
  }
}

export function createTursoDriver(url: string, authToken: string): DbDriver {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createClient } = require('@libsql/client') as typeof import('@libsql/client')
  const client = createClient({ url, authToken })
  return new TursoDriver(client)
}
