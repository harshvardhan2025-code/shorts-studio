import { describe, expect, it } from 'vitest'
import { PRICES, toMicros, usageItem } from './pricing'

describe('pricing', () => {
  it('prices a call from the table: units times unit price', () => {
    const u = usageItem('image', 'pollinations', 'black-forest-labs/flux.1-schnell', 'images', 3)
    expect(u.costUsd).toBeCloseTo(0.006, 10)
    expect(u.unitPriceUsd).toBe(0.002)
    expect(u.id).toMatch(/^[0-9a-f-]{36}$/)
  })
  it('charges Gemini output tokens at the output rate', () => {
    const u = usageItem('script', 'gemini', 'gemini-3.8-flash', 'output_tokens', 1_000_000)
    expect(u.costUsd).toBeCloseTo(3.75, 10)
    expect(u.unitPriceUsd).toBe(PRICES['gemini-3.8-flash']!.output_tokens)
  })
  it('an unknown model costs nothing but is still recorded', () => {
    const u = usageItem('voice', 'pollinations', 'someone/new-model', 'audio_tokens', 500)
    expect(u.costUsd).toBe(0)
    expect(u.units).toBe(500)
  })
  it('converts dollars to whole micro-dollars', () => {
    expect(toMicros(0.0117)).toBe(11700)
    expect(toMicros(5)).toBe(5_000_000)
  })
})
