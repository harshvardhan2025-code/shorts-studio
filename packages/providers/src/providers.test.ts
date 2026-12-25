import { describe, it, expect, vi } from 'vitest'
import { BudgetError, usageItem } from '@shorts/core'
import { Meter } from './meter'

describe('Meter', () => {
  it('keeps the usage items a provider reports, alongside the spend', async () => {
    const m = new Meter(1)
    const a = usageItem('image', 'pollinations', 'black-forest-labs/flux.1-schnell', 'images', 1)
    await m.call('images', 0.01, async () => ({ usd: a.costUsd, usage: [a] }))
    await m.call('llm', 0.01, async () => ({ usd: 0.01 }))
    expect(m.usage).toEqual([a])
    expect(m.spent).toBeCloseTo(0.012, 10)
  })
  it('stops before the paid call when over cap', async () => {
    const m = new Meter(0.1)
    const fn = vi.fn(async () => ({ usd: 0.3 }))
    await expect(m.call('videoGen', 0.3, fn)).rejects.toThrow(BudgetError)
    expect(fn).not.toHaveBeenCalled()
  })
  it('counts calls in flight, so parallel calls cannot together pass the cap', async () => {
    const m = new Meter(0.5)
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const first = m.call('video', 0.4, async () => { await gate; return { usd: 0.4 } })
    await expect(m.call('video', 0.4, async () => ({ usd: 0.4 }))).rejects.toThrow(BudgetError)
    release(); await first
    expect(m.reserved).toBe(0)
    expect(m.spent).toBe(0.4)
  })
  it('gives its reservation back when the call fails', async () => {
    const m = new Meter(1)
    await expect(m.call('tts', 0.1, async () => { throw new Error('busy') })).rejects.toThrow('busy')
    expect(m.reserved).toBe(0)
    expect(m.spent).toBe(0)
  })
  it('records spend and audit rows', async () => {
    const m = new Meter(1)
    await m.call('tts', 0.1, async () => ({ usd: 0.05 }))
    expect(m.spent).toBe(0.05)
    expect(m.audit).toHaveLength(1)
  })
})
