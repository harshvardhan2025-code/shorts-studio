import { describe, it, expect } from 'vitest'
import { makeFakeProviders } from '@shorts/providers'
import { runPipeline, type Profile } from './pipeline'

const profile: Profile = { name: 'T', niche: 'budget cooking', audience: 'students', tone: 'friendly', language: 'en', bannedTopics: [] }
const base = { n: 3, capUsdPerShort: 1.2, recentFingerprints: [] }

describe('pipeline (fake providers)', () => {
  it('produces N ready shorts with AI disclosure', async () => {
    const r = await runPipeline(profile, makeFakeProviders(), base)
    expect(r.topics).toHaveLength(3) // discovers exactly as many ideas as shorts requested
    expect(r.shorts).toHaveLength(3)
    for (const s of r.shorts) {
      expect(s.state).toBe('ready')
      expect(s.aiGenerated).toBe(true)
      expect(s.costUsd).toBeGreaterThan(0)
    }
  })
  it('redoes once and recovers when only the first attempt fails', async () => {
    const r = await runPipeline(profile, makeFakeProviders({ failScripts: 'first' }), base)
    expect(r.shorts.every((s) => s.state === 'ready' && s.attempts === 2)).toBe(true)
  })
  it('lands in needs_attention after exactly 2 attempts when always failing', async () => {
    const r = await runPipeline(profile, makeFakeProviders({ failScripts: 'always' }), base)
    expect(r.shorts.every((s) => s.state === 'needs_attention' && s.attempts === 2)).toBe(true)
  })
  it('stops a short before a paid call when over the cap', async () => {
    const r = await runPipeline(profile, makeFakeProviders(), { ...base, capUsdPerShort: 0.05 })
    expect(r.shorts.every((s) => s.state === 'failed' && /cap exceeded/.test(s.error ?? ''))).toBe(true)
  })
  it('returns fewer shorts when topics are banned', async () => {
    const r = await runPipeline({ ...profile, bannedTopics: ['idea'] }, makeFakeProviders(), base)
    expect(r.shorts).toEqual([])
  })
})
