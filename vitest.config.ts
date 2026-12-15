import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig({
  resolve: { alias: { '@shorts/core': r('./packages/core/src/index.ts'), '@shorts/providers': r('./packages/providers/src/index.ts'), '@shorts/accounts': r('./packages/accounts/src/index.ts'), '@shorts/report': r('./packages/report/src/index.ts'), '@shorts/db': r('./packages/db/src/index.ts'), '@shorts/pipeline': r('./packages/pipeline/src/index.ts') } },
  test: { include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'] },
})

