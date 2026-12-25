import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shorts/core'
import type { AccountWithProfile } from '@shorts/db'
import { RunBody, settingsOf } from './run-body'
import { channelSettings, testSettings, withSettings } from './settings'
import { concurrency, estimateFor } from './video'

const account = (over: Record<string, unknown> = {}) => ({
  id: 'a1', platform: 'youtube', externalId: 'UC1',
  profile: { id: 'p1', name: 'Chan', niche: 'cooking', audience: 'students', tone: 'warm', language: 'hi', shortsPerRun: 4, defaultSettings: {}, ...over },
}) as unknown as AccountWithProfile

describe('run settings', () => {
  it('a test run is the defaults plus what the user chose', () => {
    expect(testSettings()).toEqual(DEFAULT_SETTINGS)
    expect(testSettings({ tone: 'funny', language: 'hi', n: 2 })).toMatchObject({ tone: 'funny', language: 'hi', n: 2, audience: 'everyone' })
  })
  it('a channel run starts from its profile, then its saved defaults, then the request', () => {
    expect(channelSettings(account())).toMatchObject({ language: 'hi', tone: 'warm', audience: 'students', n: 4 })
    expect(channelSettings(account({ defaultSettings: { tone: 'calm', n: 2 } }))).toMatchObject({ tone: 'calm', n: 2, language: 'hi' })
    expect(channelSettings(account({ defaultSettings: { tone: 'calm' } }), { tone: 'funny', pro: 1 })).toMatchObject({ tone: 'funny', pro: 1 })
  })
  it('a profile with blank fields still gets a full set of settings', () => {
    expect(channelSettings(account({ tone: '', audience: '' }))).toMatchObject({ tone: 'friendly', audience: 'everyone' })
  })
  it('the run sees the channel with its settings applied, and the original is untouched', () => {
    const a = account()
    const s = channelSettings(a, { language: 'en', tone: 'funny' })
    const run = withSettings(a, s)
    expect(run.profile).toMatchObject({ language: 'en', tone: 'funny', niche: 'cooking', name: 'Chan' })
    expect(a.profile.language).toBe('hi')
  })
})

describe('run request body', () => {
  it('accepts the old top-level fields and the settings object; settings wins', () => {
    const b = RunBody.parse({ n: 2, pro: 1, niche: 'Food', language: 'hi', settings: { n: 4, tone: 'calm' } })
    expect(settingsOf(b)).toEqual({ n: 4, pro: 1, niche: 'Food', language: 'hi', tone: 'calm' })
  })
  it('an empty body is fine: every setting is optional', () => {
    expect(settingsOf(RunBody.parse({}))).toEqual({})
  })
  it('rejects an invalid setting instead of ignoring it', () => {
    expect(RunBody.safeParse({ settings: { n: 11 } }).success).toBe(false)
    expect(RunBody.safeParse({ settings: { language: 'fr' } }).success).toBe(false)
    expect(RunBody.safeParse({ n: 0 }).success).toBe(false)
  })
})

describe('estimateFor', () => {
  it('is free when topics and videos are placeholders', () => {
    expect(estimateFor({ n: 3, pro: 2 }, { explore: false, media: false }).totalUsd).toBe(0)
  })
  it('is what the balance check needs: explore plus Basic and Pro shorts', () => {
    const e = estimateFor({ n: 3, pro: 0 }, { explore: true, media: true })
    expect(e.totalUsd).toBeCloseTo(0.01 + 3 * 0.04, 10)
    expect(e.pro).toBe(0)
  })
})

describe('concurrency', () => {
  it('reads the limits from the environment and ignores nonsense', () => {
    expect(concurrency({ VOICE_CONCURRENCY: '2', CLIP_CONCURRENCY: '0', IMAGE_CONCURRENCY: 'x' })).toEqual({ voice: 2, clips: undefined, images: undefined })
    expect(concurrency({ CLIP_CONCURRENCY: '99' }).clips).toBeUndefined()
    expect(concurrency({})).toEqual({ voice: undefined, clips: undefined, images: undefined })
  })
})

describe('nicheBrief', () => {
  it('says each Home niche in full and leaves other text alone', async () => {
    const { nicheBrief } = await import('./explore')
    expect(nicheBrief('Tech')).toMatch(/AI tools/)
    expect(nicheBrief(' Tech ')).toMatch(/^Tech \(/)
    expect(nicheBrief('budget cooking')).toBe('budget cooking')
    expect(nicheBrief('')).toBe('')
  })
})
