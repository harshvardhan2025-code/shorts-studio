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
  it('records spend and audit rows', async () => {
    const m = new Meter(1)
    await m.call('tts', 0.1, async () => ({ usd: 0.05 }))
    expect(m.spent).toBe(0.05)
    expect(m.audit).toHaveLength(1)
  })
})
