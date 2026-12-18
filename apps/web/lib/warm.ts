import { sql } from 'drizzle-orm'
import { sharedDb } from '@shorts/db'
import { dbReady } from './ready'

/** Runs the migrations, then opens the connection pool with a few parallel no-op queries. */
export async function warmDatabase(): Promise<void> {
  await dbReady()
  const db = sharedDb()
  await Promise.all([1, 2, 3, 4].map(() => db.execute(sql`select 1`)))
}
