import { afterEach, describe, expect, it } from 'vitest'
import type { Providers } from '@shorts/providers'
import { limitRenders } from './render-limit'

function fake(log: { now: number; peak: number }): Providers {
  return {
    renderer: {
      render: async () => {
        log.now++; log.peak = Math.max(log.peak, log.now)
        await new Promise((r) => setTimeout(r, 15))
        log.now--
        return { ok: true }
      },
    },
  } as unknown as Providers
}

describe('limitRenders', () => {
  afterEach(() => { delete process.env.MAX_RENDERS })

  it('runs one render at a time by default and finishes them all', async () => {
    const log = { now: 0, peak: 0 }
    const p = limitRenders(fake(log))
    const out = await Promise.all([1, 2, 3, 4].map(() => p.renderer.render({} as never)))
    expect(out).toHaveLength(4)
    expect(log.peak).toBe(1)
  })

  it('allows more when MAX_RENDERS is raised', async () => {
    process.env.MAX_RENDERS = '2'
    const log = { now: 0, peak: 0 }
    const p = limitRenders(fake(log))
    await Promise.all([1, 2, 3, 4].map(() => p.renderer.render({} as never)))
    expect(log.peak).toBe(2)
  })

  it('frees the slot when a render fails', async () => {
    const p = limitRenders({ renderer: { render: async () => { throw new Error('boom') } } } as unknown as Providers)
    await expect(p.renderer.render({} as never)).rejects.toThrow('boom')
    const log = { now: 0, peak: 0 }
    await limitRenders(fake(log)).renderer.render({} as never)
    expect(log.peak).toBe(1)
  })
})
