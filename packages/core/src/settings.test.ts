import { describe, expect, it } from 'vitest'
import { estimateRun, MINUTES_PER_BASIC, MINUTES_PER_PRO } from './estimate'
import { DEFAULT_SETTINGS, resolveSettings, settingsFromProfile, ShortSettingsInputSchema } from './settings'

describe('short settings', () => {
  it('has a default for every field', () => {
    expect(DEFAULT_SETTINGS).toEqual({ n: 1, pro: 0, niche: '', language: 'en', premiumVoice: false, idea: '', agentMode: 'auto', lengthS: 0, tone: 'friendly', audience: 'everyone' })
    expect(resolveSettings()).toEqual(DEFAULT_SETTINGS)
  })
  it('keeps an idea of up to 5 lines and 600 characters, trimmed, and ignores a bad mode', () => {
    expect(resolveSettings({ idea: '  foldable phones \n\n skip rumours ' }).idea).toBe('foldable phones\nskip rumours')
    expect(resolveSettings({ idea: 'a\nb\nc\nd\ne\nf\ng' }).idea).toBe('a\nb\nc\nd\ne')
    expect(resolveSettings({ idea: 'x'.repeat(2000) }).idea).toHaveLength(600)
    expect(resolveSettings({ agentMode: 'ask' }).agentMode).toBe('ask')
    expect(resolveSettings({ agentMode: 'ask' }, { agentMode: 'sometimes' as unknown as 'ask' }).agentMode).toBe('ask')
  })
  it('keeps the premium voice choice and ignores a bad value', () => {
    expect(resolveSettings({ premiumVoice: true }).premiumVoice).toBe(true)
    expect(resolveSettings({ premiumVoice: true }, { premiumVoice: 'yes' as unknown as boolean }).premiumVoice).toBe(true)
  })
  it('later layers win, field by field', () => {
    const s = resolveSettings({ tone: 'calm', audience: 'kids', n: 5 }, { tone: 'funny' }, { n: 2 })
    expect(s).toMatchObject({ tone: 'funny', audience: 'kids', n: 2 })
  })
  it('an invalid or damaged value falls through to the layer below, then the default', () => {
    const bad = { n: 99, tone: '   ', language: 'fr', pro: -1 } as never
    expect(resolveSettings({ n: 4, tone: 'calm', language: 'hi' }, bad)).toMatchObject({ n: 4, tone: 'calm', language: 'hi', pro: 0 })
    expect(resolveSettings(bad)).toEqual(DEFAULT_SETTINGS)
  })
  it('never lets pro exceed n', () => {
    expect(resolveSettings({ n: 2, pro: 5 }).pro).toBe(2)
  })
  it('null and undefined layers are skipped', () => {
    expect(resolveSettings(null, undefined, { n: 4 }).n).toBe(4)
  })
  it('a partial input keeps missing keys missing, so they do not hide a lower layer', () => {
    expect(ShortSettingsInputSchema.parse({ tone: 'calm' })).toEqual({ tone: 'calm' })
    expect(ShortSettingsInputSchema.safeParse({ n: 11 }).success).toBe(false)
    expect(ShortSettingsInputSchema.parse({ tone: 'x', unknown: 1 })).toEqual({ tone: 'x' })
  })
  it('reads what a channel profile already implies and ignores blanks', () => {
    expect(settingsFromProfile({ language: 'hi', tone: ' warm ', audience: '', shortsPerRun: 4 })).toEqual({ language: 'hi', tone: 'warm', audience: undefined, n: 4 })
    expect(resolveSettings(settingsFromProfile({ language: 'xx', tone: '', audience: '', shortsPerRun: 99 }))).toMatchObject({ language: 'en', tone: 'friendly', n: 10 })
  })
})

describe('estimateRun', () => {
  const prices = { exploreUsd: 0.01, basicUsd: 0.04, proUsd: 0.47, proAvailable: true }
  it('adds explore, Basic and Pro shorts, and the time', () => {
    const e = estimateRun({ n: 4, pro: 1 }, prices)
    expect(e).toMatchObject({ n: 4, pro: 1, basic: 3 })
    expect(e.totalUsd).toBeCloseTo(0.01 + 3 * 0.04 + 0.47, 10)
    expect(e.minutes).toBe(3 * MINUTES_PER_BASIC + MINUTES_PER_PRO)
    expect(e.perShortUsd(true)).toBe(0.47)
    expect(e.perShortUsd(false)).toBe(0.04)
  })
  it('makes every short Basic when Pro is not available, and caps pro at n', () => {
    expect(estimateRun({ n: 3, pro: 3 }, { ...prices, proAvailable: false })).toMatchObject({ pro: 0, basic: 3 })
    expect(estimateRun({ n: 2, pro: 9 }, prices)).toMatchObject({ pro: 2, basic: 0 })
  })
  it('costs nothing when everything is a placeholder', () => {
    expect(estimateRun({ n: 3, pro: 0 }, { exploreUsd: 0, basicUsd: 0, proUsd: 0, proAvailable: false }).totalUsd).toBe(0)
  })
  it('length is automatic or 15 to 60 seconds in steps of 15', () => {
    for (const s of [15, 30, 45, 60]) expect(resolveSettings({}, { lengthS: s }).lengthS).toBe(s)
    for (const s of [10, 20, 25, 75]) expect(ShortSettingsInputSchema.safeParse({ lengthS: s }).success).toBe(false)
    expect(ShortSettingsInputSchema.safeParse({ lengthS: 0 }).success).toBe(true)
    // A length saved under the old choices (10 to 30 in steps of 5) falls back to automatic instead of blocking a run.
    expect(resolveSettings({ lengthS: 20 }).lengthS).toBe(0)
  })
})
