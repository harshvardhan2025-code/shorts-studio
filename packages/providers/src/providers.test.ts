import { describe, it, expect, vi } from 'vitest'
import { BudgetError } from '@shorts/core'
import { Meter } from './meter'

describe('Meter', () => {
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
