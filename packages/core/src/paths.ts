import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/**
 * The repo root: the nearest folder at or above `start` that holds pnpm-workspace.yaml. Each package runs from its own
 * folder (apps/web for the dev server, packages/db for migrations), so shared folders such as data/ are found from here
 * rather than from the working folder. Server-only: import it as '@shorts/core/paths', never from browser code.
 */
export function repoRoot(start: string = process.cwd()): string {
  let dir = resolve(start)
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir
    const up = dirname(dir)
    if (up === dir) return resolve(start)
    dir = up
  }
}

/** A path inside the repo, such as fromRoot('data', 'videos'). Absolute paths are kept as they are. */
export const fromRoot = (...parts: string[]): string => resolve(repoRoot(), ...parts)
