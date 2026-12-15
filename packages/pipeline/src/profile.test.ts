import { describe, it, expect } from 'vitest'
import { makeFakeProviders } from '@shorts/providers'
import { detectLanguage, suggestProfile } from './profile'

describe('detectLanguage', () => {
  it('detects Hindi and English, and abstains on too little text', () => {
    expect(detectLanguage(['सस्ता खाना बनाने के आसान तरीके'])).toBe('hi')
    expect(detectLanguage(['Easy budget meals for students'])).toBe('en')
    expect(detectLanguage(['Hi'])).toBeUndefined()
  })
})

describe('suggestProfile', () => {
  it('new empty channel: name only, no invented values', async () => {
    const s = await suggestProfile({ title: ' Shorts Studio Test ', recentTitles: [] }, makeFakeProviders().llm)
    expect(s).toMatchObject({ name: 'Shorts Studio Test', source: 'channel' })
    expect(s.niche).toBeUndefined()
    expect(s.note).toMatch(/no description or videos/)
  })
  it('without an LLM: name and language only, with an explanatory note', async () => {
    const s = await suggestProfile({ title: 'Chef', description: 'Quick dinners for busy people', recentTitles: ['5 min pasta'] })
    expect(s.niche).toBeUndefined()
    expect(s.language).toBe('en')
    expect(s.note).toMatch(/AI key/)
  })
  it('with an LLM and content: fills niche, audience and tone', async () => {
    const s = await suggestProfile({ title: 'Chef', description: 'Quick dinners', recentTitles: ['5 min pasta'] }, makeFakeProviders().llm)
    expect(s.source).toBe('channel+ai')
    expect(s.niche).toBeTruthy()
  })
})
