import { runMigrations } from '@shorts/db'

const g = globalThis as unknown as { __ready?: Promise<void> }

/** Migrations run once per server process, before the first query. A failure is retried on the next request. */
export const dbReady = (): Promise<void> => (g.__ready ??= runMigrations().catch((e) => { g.__ready = undefined; throw e }))
