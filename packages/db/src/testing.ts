import { existsSync } from 'node:fs'
import { fromRoot } from '@shorts/core/paths'
import { makeDb } from './client'

// Tests read the same settings file as the app, so they reach the same Aiven service.
const envFile = fromRoot('apps/web/.env.local')
if (existsSync(envFile)) process.loadEnvFile(envFile)

/**
 * Where the database tests run: their own database on the Aiven service, never the app's data, because tests empty
 * their tables. It is DATABASE_URL_TEST, or DATABASE_URL with "_test" added to the database name. `suffix` makes
 * a second one so two test files can run side by side.
 */
export function testUrl(suffix = ''): string {
  const explicit = process.env.DATABASE_URL_TEST
  const base = explicit ?? process.env.DATABASE_URL
  if (!base) throw new Error('Database tests need Aiven: set DATABASE_URL in apps/web/.env.local (tests use their own database next to it).')
  const u = new URL(base)
  if (!explicit) u.pathname += '_test'
  if (!/test/i.test(u.pathname)) throw new Error(`DATABASE_URL_TEST must name a test database (got "${u.pathname.slice(1)}"): tests empty their tables.`)
  u.pathname += suffix
  return u.toString()
}

/** Creates the test database on the service if it is not there yet (connects through the app's own database). */
export async function ensureDatabase(url: string): Promise<void> {
  const name = new URL(url).pathname.slice(1)
  const admin = makeDb(process.env.DATABASE_URL ?? url.replace(`/${name}`, '/defaultdb'))
  try {
    if (!(await admin.sql`select 1 from pg_database where datname = ${name}`).length) await admin.sql.unsafe(`create database "${name}"`)
  } finally {
    await admin.sql.end()
  }
}
