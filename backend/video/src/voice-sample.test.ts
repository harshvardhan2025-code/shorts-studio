import { describe, expect, it } from 'vitest'
import { promptMatch, VOICE_PROMPTS } from './voice-sample'

describe('voice sample prompts', () => {
  it('have about 25 words in each language', () => {
    for (const lang of ['en', 'hi'] as const) { const n = VOICE_PROMPTS[lang].split(/\s+/).length; expect(n).toBeGreaterThanOrEqual(20); expect(n).toBeLessThanOrEqual(32) }
  })
  it('match the sentence read back, ignoring case and punctuation', () => {
    expect(promptMatch(VOICE_PROMPTS.en, VOICE_PROMPTS.en.toUpperCase().replace(/[,.]/g, '').split(' '))).toBe(1)
    expect(promptMatch(VOICE_PROMPTS.hi, [VOICE_PROMPTS.hi])).toBe(1)
  })
  it('score low for other words, and count a repeated word only as often as it was said', () => {
    expect(promptMatch(VOICE_PROMPTS.en, ['hello', 'there', 'friend'])).toBe(0)
    expect(promptMatch('go go go', ['go'])).toBeCloseTo(1 / 3, 5)
    expect(promptMatch('', ['x'])).toBe(0)
  })
  it('keep at least half of a Hindi sentence when Whisper misspells a few words', () => {
    const heard = VOICE_PROMPTS.hi.replace('शुरू', 'सुरु').replace('कहानी', 'कहानि')
    expect(promptMatch(VOICE_PROMPTS.hi, [heard])).toBeGreaterThanOrEqual(0.5)
  })
})
