import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { readFileSync } from 'node:fs'
import { fromRoot } from '@shorts/core/paths'
import * as schema from './schema'

export type Db = ReturnType<typeof makeDb>['db']
// Resolved from the repo root, whichever package is running. A static new URL(..., import.meta.url) would make Next's
// bundler try to treat the folder as a module.
const MIGRATIONS = process.env.MIGRATIONS_DIR ?? fromRoot('packages/db/migrations')

/**
 * A hosted database such as Aiven signs its certificate with its own CA. With DATABASE_CA_CERT set to that file, the
 * server is verified; `?sslmode=require` alone only encrypts. On a host without
 * files, the variable may hold the certificate text itself.
 */
export function connectionOptions(url: string, caPath = process.env.DATABASE_CA_CERT): postgres.Options<{}> {
  // DB_DEBUG=1 prints every query, to see how many a screen makes.
  const base = { max: 5, onnotice: () => {}, ...(process.env.DB_DEBUG ? { debug: (_c: number, q: string) => console.log('SQL', q.replace(/\s+/g, ' ').slice(0, 100)) } : {}) }
  if (!caPath) return base
  let ca: string
  try {
    ca = caPath.includes('BEGIN CERTIFICATE') ? caPath.replace(/\\n/g, '\n') : readFileSync(fromRoot(caPath), 'utf8')
  } catch {
    throw new Error(`DATABASE_CA_CERT: cannot read ${fromRoot(caPath)}`)
  }
  return { ...base, ssl: { ca, rejectUnauthorized: true } }
}

export function makeDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL is not set. Paste the Aiven Service URI into apps/web/.env.local (see docs/database.md).')
  const sql = postgres(url, connectionOptions(url))
  return { db: drizzle(sql, { schema }), sql }
}

/** Create the vector extension, then apply any pending migrations. Safe to run on every start. */
export async function runMigrations(url?: string, folder: string = MIGRATIONS): Promise<void> {
  const { db, sql } = makeDb(url)
  try {
    await sql`CREATE EXTENSION IF NOT EXISTS vector`
    await migrate(db, { migrationsFolder: folder })
  } finally {
    await sql.end()
  }
}

/** One shared connection pool per process (Next dev reloads would otherwise open a new pool each time). */
const g = globalThis as unknown as { __db?: ReturnType<typeof makeDb> }
export const sharedDb = (): Db => (g.__db ??= makeDb()).db
