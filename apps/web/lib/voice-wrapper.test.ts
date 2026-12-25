import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { basicWrapper } from './video'

const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version']); return true } catch { return false } })()
const sample = (over: Partial<{ enabled: boolean; useWhere: string }> = {}) => async () => ({ audio: new Uint8Array([1, 2]), mime: 'audio/mpeg', enabled: true, useWhere: '', ...over })

// basicWrapper is only on with a Pollinations key and ffmpeg, so these run where both exist.
describe.runIf(hasFfmpeg)('which run uses the user\'s own voice', () => {
  const old = { key: process.env.POLLINATIONS_API_KEY, media: process.env.MEDIA }
  beforeAll(() => { process.env.POLLINATIONS_API_KEY = 'sk_test'; delete process.env.MEDIA })
  afterAll(() => { process.env.POLLINATIONS_API_KEY = old.key; if (old.media !== undefined) process.env.MEDIA = old.media })

  it('an enabled voice in the run\'s language is used, with the user\'s note', async () => {
    const m = await basicWrapper(true, undefined, false, { owner: 'u1', language: 'en' }, { sample: sample({ useWhere: 'only the intro' }) })
    expect(m?.myVoice).toEqual({ where: 'only the intro' })
  })
  it('asks for the sample of the run\'s language', async () => {
    const asked: string[] = []
    await basicWrapper(true, undefined, false, { owner: 'u1', language: 'hi' }, { sample: async (uid, lang) => { asked.push(`${uid}:${lang}`); return undefined } })
    expect(asked).toEqual(['u1:hi'])
  })
  it('no voice saved for that language, or a switched off voice: the normal voices, no note', async () => {
    expect((await basicWrapper(true, undefined, false, { owner: 'u1', language: 'hi' }, { sample: async () => undefined }))?.myVoice).toBeUndefined()
    expect((await basicWrapper(true, undefined, false, { owner: 'u1', language: 'en' }, { sample: sample({ enabled: false }) }))?.myVoice).toBeUndefined()
  })
  it('without a voice owner nothing is looked up', async () => {
    let looked = false
    const m = await basicWrapper(true, undefined, false, undefined, { sample: async () => { looked = true; return undefined } })
    expect(looked).toBe(false)
    expect(m?.myVoice).toBeUndefined()
  })
})
