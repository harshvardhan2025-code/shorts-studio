import { describe, expect, it } from 'vitest'
import { makePollinations } from './index'
import { BASE_VOICES, PREMIUM_VOICES, cueFor, pickVoice, baseReference } from './voices'

const audioRes = (bytes = [1, 2, 3]) => new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'audio/mpeg' } })

describe('voice catalogs', () => {
  it('has a reference clip for every base voice, in both languages', async () => {
    for (const lang of ['en', 'hi'] as const) for (const v of BASE_VOICES) expect((await baseReference(v.id, lang)).length).toBeGreaterThan(20000)
  })
  it('picks by gender, then age, then tone words', () => {
    expect(pickVoice(BASE_VOICES, { gender: 'male', age: 'adult', tone: 'deep gruff' }, 'Raja').id).toBe('man-deep')
    expect(pickVoice(BASE_VOICES, { gender: 'female', age: 'elder' }).id).toBe('woman-elder')
    expect(pickVoice(BASE_VOICES, { gender: 'male', age: 'child' }).id).toBe('boy')
    expect(pickVoice(PREMIUM_VOICES, { gender: 'male', age: 'elder', tone: 'wise' }).gender).toBe('male')
  })
  it('gives a character the same voice every time', () => {
    const spec = { gender: 'female' as const, age: 'young' as const }
    expect(pickVoice(PREMIUM_VOICES, spec, 'Mimi').id).toBe(pickVoice(PREMIUM_VOICES, spec, 'Mimi').id)
  })
  it('uses the other gender only when a catalog has none of the wanted one', () => {
    const males = BASE_VOICES.filter((v) => v.gender === 'male')
    expect(pickVoice(males, { gender: 'female', age: 'child' }).gender).toBe('male')
  })
  it('adds a delivery cue only when the preset is not the wanted age', () => {
    const elli = PREMIUM_VOICES.find((v) => v.id === 'elli')!
    expect(cueFor(elli, { gender: 'female', age: 'child' })).toContain('young child')
    expect(cueFor(elli, { gender: 'female', age: 'young' })).toBe('')
    expect(cueFor(PREMIUM_VOICES.find((v) => v.id === 'bill')!, { gender: 'male', age: 'elder' })).toBe('')
  })
  it('sends the reference as reference_audio, uploads raw bytes and ignores a failed delete', async () => {
    const seen: { url: string; init: RequestInit }[] = []
    const pol = makePollinations({ apiKey: 'k', sleep: async () => {}, fetch: async (u, init) => {
      seen.push({ url: String(u), init: init! })
      if (String(u).endsWith('/upload')) return new Response(JSON.stringify({ id: 'a1', url: 'https://m/a1' }), { status: 200, headers: { 'content-type': 'application/json' } })
      if (init?.method === 'DELETE') throw new Error('network')
      return audioRes()
    } })
    const up = await pol.uploadReference(new Uint8Array([1]), 'audio/mpeg')
    await pol.speech('zyphra/zonos3-mini', 'alloy', 'hi', { referenceAudio: up.url })
    await expect(pol.deleteUpload(up.id)).resolves.toBeUndefined()
    expect(JSON.parse(String(seen[1]!.init.body))).toEqual({ model: 'zyphra/zonos3-mini', voice: 'alloy', input: 'hi', reference_audio: 'https://m/a1' })
    expect(seen[0]!.url).toBe('https://media.pollinations.ai/upload')
    expect((seen[0]!.init.headers as Record<string, string>)['Content-Type']).toBe('audio/mpeg')
  })
})
