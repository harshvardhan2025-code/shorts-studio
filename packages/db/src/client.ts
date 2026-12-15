import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { resolve } from 'node:path'
import * as schema from './schema'

export type Db = ReturnType<typeof makeDb>['db']
export const DEFAULT_URL = 'postgres://shorts:shorts_dev_only@localhost:5433/shorts'
// Resolved from the working directory (the repo root for dev, tests and the CLI). A static new URL(..., import.meta.url)
// would make Next's bundler try to treat the folder as a module.
const MIGRATIONS = process.env.MIGRATIONS_DIR ?? resolve(process.cwd(), 'packages/db/migrations')

export function makeDb(url = process.env.DATABASE_URL ?? DEFAULT_URL) {
  const sql = postgres(url, { max: 5, onnotice: () => {} })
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
