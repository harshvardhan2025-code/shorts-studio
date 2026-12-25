import { describe, expect, it } from 'vitest'
import { checkUpload, MAX_VOICE_BYTES, VoicePatch } from './voice-api'

const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null })
const good = { 'x-voice-consent': 'yes', 'x-voice-lang': 'hi', 'x-voice-source': 'uploaded', 'content-length': '5000' }

describe('voice upload checks', () => {
  it('accepts a complete request', () => { expect(checkUpload(h(good))).toEqual({ ok: true, lang: 'hi', source: 'uploaded' }) })
  it('needs the consent header to say yes', () => {
    expect(checkUpload(h({ ...good, 'x-voice-consent': 'no' }))).toMatchObject({ ok: false, status: 400 })
    expect(checkUpload(h({ ...good, 'x-voice-consent': '' }))).toMatchObject({ ok: false, status: 400 })
  })
  it('needs a known language and source', () => {
    expect(checkUpload(h({ ...good, 'x-voice-lang': 'fr' }))).toMatchObject({ ok: false, status: 400 })
    expect(checkUpload(h({ ...good, 'x-voice-source': 'stolen' }))).toMatchObject({ ok: false, status: 400 })
  })
  it('rejects an empty or oversize body', () => {
    expect(checkUpload(h({ ...good, 'content-length': '0' }))).toMatchObject({ ok: false, status: 400 })
    expect(checkUpload(h({ ...good, 'content-length': String(MAX_VOICE_BYTES + 1) }))).toMatchObject({ ok: false, status: 413 })
    expect(checkUpload(h({ ...good, 'content-length': '' }))).toMatchObject({ ok: false, status: 400 })
  })
})

describe('voice change', () => {
  it('takes the switch, the note, or both, and nothing else', () => {
    expect(VoicePatch.safeParse({ enabled: false }).success).toBe(true)
    expect(VoicePatch.safeParse({ useWhere: 'the intro' }).success).toBe(true)
    expect(VoicePatch.safeParse({}).success).toBe(false)
    expect(VoicePatch.safeParse({ enabled: 'yes' }).success).toBe(false)
    expect(VoicePatch.safeParse({ useWhere: 'x'.repeat(301) }).success).toBe(false)
  })
})
