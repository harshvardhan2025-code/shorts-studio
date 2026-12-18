import { defineConfig } from 'vitest/config'

// The database is remote (Aiven), so each test gets more time than the 5 s default.
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 60_000 } })
