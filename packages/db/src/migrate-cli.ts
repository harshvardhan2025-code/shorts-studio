import { existsSync } from 'node:fs'
import { fromRoot } from '@shorts/core/paths'
import { runMigrations } from './client'

// The same file the web app reads, so migrations reach the same database. Variables already set take priority.
const envFile = fromRoot('apps/web/.env.local')
if (existsSync(envFile)) process.loadEnvFile(envFile)
await runMigrations()
console.log(`migrations applied to ${new URL(process.env.DATABASE_URL || 'postgres://localhost').hostname}`)
