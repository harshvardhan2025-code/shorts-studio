import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeFakeProviders } from '@shorts/providers'
import { alignWords, buildAss, basicConfig, makePollinations, withBasic, type Pollinations } from './index'

const audioRes = (bytes = [1, 2, 3]) => new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
const errRes = (status: number, message: string) =>
  new Response(JSON.stringify({ success: false, error: { message } }), { status, headers: { 'content-type': 'application/json' } })

describe('Pollinations client', () => {
  it('sends the key as a Bearer token and retries a busy reply', async () => {
    const seen: RequestInit[] = []
    const waits: number[] = []
    const replies = [errRes(503, 'busy'), audioRes()]
    const pol = makePollinations({ apiKey: 'sk_test', fetch: async (_u, init) => { seen.push(init!); return replies.shift()! }, sleep: async (ms) => { waits.push(ms) } })
    const out = await pol.speech('zyphra/zonos3-mini', 'alloy', 'hello')
    expect([...out]).toEqual([1, 2, 3])
    expect(waits).toEqual([3000])
    expect((seen[0]!.headers as Record<string, string>).Authorization).toBe('Bearer sk_test')
    expect(JSON.parse(String(seen[0]!.body))).toEqual({ model: 'zyphra/zonos3-mini', voice: 'alloy', input: 'hello' })
  })
  it('fails at once on a request error, with the reason', async () => {
    let calls = 0
    const pol = makePollinations({ apiKey: 'k', fetch: async () => { calls++; return errRes(402, 'This model uses the paid balance only') }, sleep: async () => {} })
    await expect(pol.speech('m', 'v', 't')).rejects.toThrow(/voice failed: 402 This model uses the paid balance only/)
    expect(calls).toBe(1)
  })
  it('gives up after three busy retries', async () => {
    let calls = 0
    const pol = makePollinations({ apiKey: 'k', fetch: async () => { calls++; return errRes(429, 'slow down') }, sleep: async () => {} })
    await expect(pol.image('m', 'a lion', { seed: 1, width: 1080, height: 1920 })).rejects.toThrow(/image failed: 429/)
    expect(calls).toBe(4)
  })
  it('reads word timings and drops punctuation-only words', async () => {
    const pol = makePollinations({
      apiKey: 'k', sleep: async () => {},
      fetch: async () => new Response(JSON.stringify({ words: [{ word: ' शेर', start: 0, end: 0.4 }, { word: '।', start: 0.4, end: 0.5 }], usage: { seconds: 4 } }), { headers: { 'content-type': 'application/json' } }),
    })
    expect(await pol.transcribe('openai/whisper-large-v3', new Uint8Array([1]), 'hi')).toEqual({ words: [{ word: 'शेर', start: 0, end: 0.4 }], seconds: 4 })
  })
})

describe('caption timing', () => {
  it("uses Whisper's times with the script's spelling when the word counts match", () => {
    const r = alignWords('एक नन्हा चूहा', [{ word: 'एक', start: 0.1, end: 0.3 }, { word: 'नन्हा', start: 0.3, end: 0.6 }, { word: 'चुहा', start: 0.6, end: 1 }], 1.2)
    expect(r.how).toBe('whisper')
    expect(r.words.map((w) => w.word)).toEqual(['एक', 'नन्हा', 'चूहा'])
    expect(r.words[2]).toEqual({ word: 'चूहा', startS: 0.6, endS: 1 })
  })
  it('spreads the words by length over the speech when Whisper heard a different count', () => {
    const r = alignWords('aa bbbb', [{ word: 'x', start: 1, end: 4 }], 5)
    expect(r.how).toBe('estimated')
    expect(r.words[0]).toEqual({ word: 'aa', startS: 1, endS: 2 })
    expect(r.words[1]).toEqual({ word: 'bbbb', startS: 2, endS: 4 })
  })
  it('still times every word when Whisper heard nothing', () => {
    const r = alignWords('one two', [], 2)
    expect(r.how).toBe('estimated')
    expect(r.words).toHaveLength(2)
    expect(r.words[1]!.endS).toBeLessThanOrEqual(2)
  })
})

describe('captions file', () => {
  it('shows up to 4 words at a time with exactly the spoken word highlighted', () => {
    const words = ['a', 'b', 'c', 'd', 'e'].map((w, i) => ({ word: w, startS: i, endS: i + 0.9 }))
    const ass = buildAss(words, { font: 'Nirmala UI', width: 1080, height: 1920 })
    const lines = ass.split('\n').filter((l) => l.startsWith('Dialogue:'))
    expect(lines).toHaveLength(5)
    expect(lines[0]).toBe('Dialogue: 0,0:00:00.00,0:00:01.00,Cap,,0,0,0,,{\\c&H00FFFF&}a{\\c&HFFFFFF&} b c d')
    expect(lines[4]).toBe('Dialogue: 0,0:00:04.00,0:00:04.90,Cap,,0,0,0,,{\\c&H00FFFF&}e{\\c&HFFFFFF&}')
    expect(ass).toContain('Style: Cap,Nirmala UI,')
  })
})

describe('Pollinations video', () => {
  it('asks for a silent 9:16 clip of the given length and waits up to ten minutes', async () => {
    let url = ''
    const pol = makePollinations({ apiKey: 'k', fetch: async (u) => { url = String(u); return new Response(new Uint8Array([9]), { headers: { 'content-type': 'video/mp4' } }) }, sleep: async () => {} })
    expect([...(await pol.video('bytedance/seedance-1-pro-fast', 'a lion', { seconds: 5, aspectRatio: '9:16' }))]).toEqual([9])
    const q = new URL(url)
    expect(q.pathname).toBe('/video/a%20lion')
    expect(Object.fromEntries(q.searchParams)).toEqual({ model: 'bytedance/seedance-1-pro-fast', duration: '5', aspectRatio: '9:16', audio: 'false' })
  })
  it('says a paid-only model needs the paid balance', async () => {
    const pol = makePollinations({ apiKey: 'k', fetch: async () => errRes(402, 'paid balance only'), sleep: async () => {} })
    await expect(pol.video('m', 'p', { seconds: 4, aspectRatio: '9:16' })).rejects.toThrow(/video failed: 402 paid balance only/)
  })
})

describe('config', () => {
  it('makes video clips with Seedance 2.0 Fast unless SCENE_VIDEO=off', () => {
    expect(basicConfig({}).video).toMatchObject({ on: true, model: 'bytedance/seedance-1-pro-fast', minS: 2, maxS: 10 })
    expect(basicConfig({ VIDEO_MAX_S: '2' }).video.maxS).toBe(2)
    expect(basicConfig({ SCENE_VIDEO: 'off' }).video.on).toBe(false)
  })
  it('lets env override the base and premium voice models', () => {
    const c = basicConfig({ VOICE_MODEL_PREMIUM: 'elevenlabs/eleven-v4-turbo' })
    expect(c.voice.premium.model).toBe('elevenlabs/eleven-v4-turbo')
    expect(c.voice.base.model).toBe('zyphra/zonos3-mini')
  })
})

const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version']); return true } catch { return false } })()

describe.runIf(hasFfmpeg)('Basic voice, pictures and assembly (ffmpeg)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'video-test-'))
  const make = (args: string[], out: string) => { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args, join(dir, out)]); return new Uint8Array(readFileSync(join(dir, out))) }
  const tone = make(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.5', '-ar', '44100'], 'tone.mp3')
  const jpg = make(['-f', 'lavfi', '-i', 'color=c=green:s=576x1024', '-frames:v', '1'], 'img.jpg')
  // A 2 s clip, shorter than the voice, in a size the renderer must scale and crop.
  const clip = make(['-f', 'lavfi', '-i', 'testsrc=s=480x848:r=24:d=2', '-pix_fmt', 'yuv420p'], 'clip.mp4')
  const calls: string[] = []
  const pol: Pollinations = {
    speech: async (model, voice, text, o) => { calls.push(`speech ${model} ${voice} ${text}${o?.referenceAudio ? ` ref=${o.referenceAudio}` : ''}`); return tone },
    uploadReference: async () => { calls.push('upload'); return { id: 'up1', url: 'https://media.example/up1' } },
    deleteUpload: async (id) => { calls.push(`delete ${id}`) },
    transcribe: async () => ({ words: [{ word: 'one', start: 0.1, end: 0.5 }, { word: 'two', start: 0.6, end: 1.2 }], seconds: 2 }),
    image: async () => jpg,
    video: async () => clip,
  }
  const p = withBasic(makeFakeProviders(), { pollinations: pol, config: { ...basicConfig({}), video: { ...basicConfig({}).video, on: false } } })
  const pv = withBasic(makeFakeProviders(), { pollinations: pol })

  it('voices a scene: measured length, words timed inside it, usage for voice and timings', async () => {
    const v = await p.tts.speak('one two', 'default', 'en')
    expect(v.durationS).toBeGreaterThan(1.4)
    expect(v.durationS).toBeLessThan(2)
    expect(v.words.map((w) => w.word)).toEqual(['one', 'two'])
    expect(v.usage!.map((u) => u.step)).toEqual(['voice', 'timings'])
    expect(v.usage![0]!.model).toBe('zyphra/zonos3-mini')
    expect(v.usd).toBeCloseTo(v.usage!.reduce((a, u) => a + u.costUsd, 0), 10)
  })

  it('base voice: clones the reference clip picked for the character, then removes the upload', async () => {
    calls.length = 0
    await p.tts.speak('one two', 'Mimi', 'hi', { gender: 'female', age: 'child', tone: 'tiny squeaky' })
    expect(calls).toEqual(['upload', 'speech zyphra/zonos3-mini alloy one two ref=https://media.example/up1', 'delete up1'])
  })
  it('my voice: clones the user\'s own sample (not a catalog clip), also when premium voices are on, and removes the upload', async () => {
    calls.length = 0
    const mine = withBasic(makeFakeProviders(), { pollinations: pol, premiumVoice: true, myVoice: { audio: new Uint8Array([7, 7, 7]), mime: 'audio/mpeg' } })
    const v = await mine.tts.speak('one two', 'my-voice', 'en')
    expect(calls).toEqual(['upload', 'speech zyphra/zonos3-mini alloy one two ref=https://media.example/up1', 'delete up1'])
    expect(v.usage![0]!.model).toBe('zyphra/zonos3-mini')
  })
  it('my voice: without a saved sample the narrator voice is used instead', async () => {
    calls.length = 0
    await p.tts.speak('one two', 'my-voice', 'en')
    expect(calls[1]).toMatch(/^speech zyphra\/zonos3-mini alloy one two ref=/)
  })
  it('base voice: the upload is removed even when the speech call fails', async () => {
    calls.length = 0
    const bad = withBasic(makeFakeProviders(), { pollinations: { ...pol, speech: async () => { throw new Error('busy') } } })
    await expect(bad.tts.speak('x', 'narrator', 'en')).rejects.toThrow('busy')
    expect(calls).toEqual(['upload', 'delete up1'])
  })
  it('premium voice: an ElevenLabs preset, with a delivery cue for a child, charged at the ElevenLabs price', async () => {
    calls.length = 0
    const prem = withBasic(makeFakeProviders(), { pollinations: pol, premiumVoice: true })
    const v = await prem.tts.speak('one two', 'Mimi', 'en', { gender: 'female', age: 'child', tone: 'playful high' })
    expect(calls).toEqual(['speech elevenlabs/eleven-v4 elli [speaking in the high, small voice of a young child] one two'])
    expect(v.usage![0]).toMatchObject({ step: 'voice', model: 'elevenlabs/eleven-v4' })
  })

  it('makes a picture and records one image of usage', async () => {
    const img = await p.images!.generate('a lion', { seed: 1, width: 1080, height: 1920 })
    expect(img.file.length).toBeGreaterThan(0)
    expect(img.usage).toHaveLength(1)
    expect(img.usd).toBe(0.002)
  })

  it('makes one video clip per scene for Pro: 2 to 10 seconds, charged per second', async () => {
    expect(pv.sceneClips).toBeDefined()
    expect(pv.images).toBeDefined() // Basic shorts still use pictures
    const short = await pv.sceneClips!.generate('a lion', { seconds: 0.4, width: 1080, height: 1920 })
    expect(short.usage![0]).toMatchObject({ step: 'video', model: 'bytedance/seedance-1-pro-fast', unit: 'video_seconds', units: 2 })
    expect(short.usd).toBeCloseTo(0.042, 10)
    const long = await pv.sceneClips!.generate('a lion', { seconds: 14, width: 1080, height: 1920 })
    expect(long.usage![0]!.units).toBe(10)
    expect(long.usd).toBeCloseTo(0.21, 10)
  })

  it('fits a video clip to the voice: 1080x1920, as long as the voice, with the voice as its sound', async () => {
    const v = await p.tts.speak('one two', 'default', 'en')
    const scenes = [0, 1].map(() => ({ audio: v.audio, durationS: v.durationS!, words: v.words, video: clip }))
    const script = { hook: 'h', beats: [], cta: 'c', title: 't', description: '', caption: '', hashtags: [], language: 'en' as const }
    const out = await pv.renderer.render({ script, voice: new Uint8Array(), words: [], clips: [], scenes })
    expect(out.durationS).toBeGreaterThan(2 * v.durationS! - 0.2)
    expect(out.durationS).toBeLessThan(2 * v.durationS! + 0.3)
    const file = join(dir, 'video-out.mp4')
    writeFileSync(file, out.file)
    expect(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', file]).toString()).toContain('h264,1080,1920')
  }, 60000)

  it('assembles scenes into a 1080x1920 mp4 as long as the voice clips together', async () => {
    const v = await p.tts.speak('one two', 'default', 'en')
    const scenes = [0, 1].map(() => ({ audio: v.audio, durationS: v.durationS!, words: v.words, image: jpg }))
    const script = { hook: 'h', beats: [], cta: 'c', title: 't', description: '', caption: '', hashtags: [], language: 'en' as const }
    const out = await p.renderer.render({ script, voice: new Uint8Array(), words: [], clips: [], scenes })
    expect(out.durationS).toBeGreaterThan(2 * v.durationS! - 0.2)
    expect(out.durationS).toBeLessThan(2 * v.durationS! + 0.3)
    expect(out.firstWordAtS).toBe(v.words[0]!.startS)
    expect(out.thumb.length).toBeGreaterThan(0)
    const file = join(dir, 'out.mp4')
    writeFileSync(file, out.file)
    const streams = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', file]).toString()
    expect(streams).toContain('h264,1080,1920')
    expect(streams).toContain('aac')
  }, 60000)

  it('refuses to render without scenes', async () => {
    const script = { hook: 'h', beats: [], cta: 'c', title: 't', description: '', caption: '', hashtags: [], language: 'en' as const }
    await expect(p.renderer.render({ script, voice: new Uint8Array(), words: [], clips: [] })).rejects.toThrow(/scenes/)
  })

  it.sequential('cleans up', () => { rmSync(dir, { recursive: true, force: true }) })
})
