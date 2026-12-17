import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fromRoot, repoRoot } from './paths'

describe('repoRoot', () => {
  const root = mkdtempSync(join(tmpdir(), 'root-'))
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n')
  const deep = join(root, 'apps', 'web', 'lib')
  mkdirSync(deep, { recursive: true })

  it('finds the folder holding pnpm-workspace.yaml from a package folder', () => {
    expect(repoRoot(deep)).toBe(root)
  })

  it('returns the start folder when no workspace file is above it', () => {
    const lone = mkdtempSync(join(tmpdir(), 'lone-'))
    expect(repoRoot(lone)).toBe(lone)
  })

  it('resolves paths from the real repo root whatever the working folder', () => {
    expect(fromRoot('data', 'videos')).toBe(join(repoRoot(), 'data', 'videos'))
  })
})
