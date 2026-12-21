import { describe, it, expect } from 'vitest'
import { makeFakeProviders } from '@shorts/providers'
import { usageItem } from '@shorts/core'
import { remakeShort, runPipeline, type Profile } from './pipeline'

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
  it('voices each scene separately: scene 1 is the hook plus beat 1, then one per beat', async () => {
    const p = makeFakeProviders()
    const said: string[] = []
    const speak = p.tts.speak
    p.tts.speak = async (text, v, l) => { said.push(text); return speak(text, v, l) }
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    const s = r.shorts[0]!.script!
    expect(said).toHaveLength(s.beats.length)
    expect(said[0]).toBe(`${s.hook} ${s.beats[0]!.text}`)
    expect(said[1]).toBe(s.beats[1]!.text)
  })
  it('lays scene words end to end, so the second scene starts after the first one ends', async () => {
    const p = makeFakeProviders()
    let seen: { words: { startS: number }[]; scenes?: { durationS: number }[] } | undefined
    p.images = { generate: async () => ({ file: new Uint8Array([1]), usd: 0.002 }) }
    const render = p.renderer.render
    p.renderer.render = async (i) => { seen = i; return render(i) }
    await runPipeline(profile, p, { ...base, n: 1 })
    const firstSceneEnd = seen!.scenes![0]!.durationS
    const words = seen!.words
    expect(words[0]!.startS).toBeLessThan(1)
    expect(words.some((w) => w.startS >= firstSceneEnd)).toBe(true)
    expect([...words].sort((a, b) => a.startS - b.startS)).toEqual(words)
  })
  it('makes one image per scene when an image provider is set, and passes scenes to the renderer', async () => {
    const p = makeFakeProviders()
    const prompts: string[] = []
    const seeds = new Set<number>()
    p.images = { generate: async (prompt, o) => { prompts.push(prompt); seeds.add(o.seed); return { file: new Uint8Array([1]), usd: 0.002 } } }
    let scenes = 0
    const render = p.renderer.render
    p.renderer.render = async (i) => { scenes = i.scenes?.length ?? 0; return render(i) }
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    const s = r.shorts[0]!
    expect(s.state).toBe('ready')
    expect(prompts).toHaveLength(s.script!.beats.length)
    expect(scenes).toBe(s.script!.beats.length)
    expect(seeds.size).toBe(1) // same seed for the whole short, so the pictures look alike
    expect(s.checks.find((c) => c.check === 'visual_coverage')?.level).toBe('pass')
  })
  it('makes one video clip per scene, as long as that scene is spoken, and gives the renderer clips not pictures', async () => {
    const p = makeFakeProviders()
    const asked: number[] = []
    p.sceneClips = { generate: async (_prompt, o) => { asked.push(o.seconds); return { file: new Uint8Array([2]), usd: 0.3 } } }
    p.images = { generate: async () => { throw new Error('pictures must not be made when clips are') } }
    let seen: { scenes?: { image?: Uint8Array; video?: Uint8Array; durationS: number }[] } | undefined
    const render = p.renderer.render
    p.renderer.render = async (i) => { seen = i; return render(i) }
    const r = await runPipeline(profile, p, { ...base, n: 1, capUsdPerShort: 20, pro: 1 })
    const s = r.shorts[0]!
    // The fake script ignores the 20 s instruction, so the Pro length check (10 to 22 s) catches it.
    expect(s.checks.find((c) => c.check === 'length')?.detail).toContain('10-22')
    expect(s.pro).toBe(true)
    expect(asked).toHaveLength(s.script!.beats.length)
    expect(asked).toEqual(seen!.scenes!.map((x) => x.durationS))
    expect(seen!.scenes!.every((x) => x.video && !x.image)).toBe(true)
    expect(s.costUsd).toBeGreaterThan(0.3 * asked.length - 0.01)
  })
  it('makes Basic shorts first with pictures and only the last ones Pro with clips', async () => {
    const p = makeFakeProviders()
    let clips = 0, pics = 0
    p.sceneClips = { generate: async () => { clips++; return { file: new Uint8Array([2]), usd: 0.1 } } }
    p.images = { generate: async () => { pics++; return { file: new Uint8Array([1]), usd: 0.002 } } }
    const seen: boolean[] = []
    const r = await runPipeline(profile, p, { ...base, n: 3, capUsdPerShort: 20, pro: 1, beforeShort: async (isPro) => { seen.push(isPro); return undefined } })
    expect(seen).toEqual([false, false, true])
    expect(r.shorts.map((s) => !!s.pro)).toEqual([false, false, true])
    expect(clips).toBe(r.shorts[2]!.script!.beats.length)
    expect(pics).toBeGreaterThan(0)
  })
  it('writes a Pro script for at most 20 seconds and allows Pro shorts up to 22 s; Basic keeps 20 to 60', async () => {
    const p = makeFakeProviders()
    p.sceneClips = { generate: async () => ({ file: new Uint8Array([2]), usd: 0.1 }) }
    const prompts: string[] = []
    const json = p.llm.json
    p.llm.json = (async (o: { task: string; prompt: string }) => { if (o.task === 'script') prompts.push(o.prompt); return json(o as never) }) as typeof p.llm.json
    await runPipeline(profile, p, { ...base, n: 2, capUsdPerShort: 20, pro: 1 })
    expect(prompts).toHaveLength(2)
    expect(prompts[0]).not.toContain('LENGTH OVERRIDE')
    expect(prompts[1]).toContain('at most 20 seconds')
  })
  it('keeps the usage items paid providers report on the short and on discovery', async () => {
    const p = makeFakeProviders()
    const item = usageItem('voice', 'pollinations', 'zyphra/zonos3-mini', 'audio_tokens', 100)
    const speak = p.tts.speak
    p.tts.speak = async (...a) => ({ ...(await speak(...a)), usage: [{ ...item, id: crypto.randomUUID() }] })
    const discover = p.research.discover
    p.research.discover = async (...a) => ({ ...(await discover(...a)), usage: [usageItem('discover', 'gemini', 'gemini-3.8-flash', 'input_tokens', 10)] })
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(r.discoverUsage).toHaveLength(1)
    expect(r.shorts[0]!.usage.filter((u) => u.step === 'voice')).toHaveLength(r.shorts[0]!.script!.beats.length)
  })
  it('stops before the next short when beforeShort gives a reason', async () => {
    let calls = 0
    const r = await runPipeline(profile, makeFakeProviders(), { ...base, beforeShort: async () => (++calls > 1 ? 'Not enough credits' : undefined) })
    expect(r.shorts).toHaveLength(1)
    expect(r.stopped).toBe('Not enough credits')
  })
  it('makes nothing when every short is required and topics fall short', async () => {
    const r = await runPipeline({ ...profile, bannedTopics: ['idea'] }, makeFakeProviders(), { ...base, requireAll: true })
    expect(r.shorts).toEqual([])
    expect(r.stoppedKind).toBe('no_topics')
  })
  it('shows the script while the video is still being made', async () => {
    let early = false
    await runPipeline(profile, makeFakeProviders(), { ...base, n: 1, onUpdate: (r) => { const s = r.shorts[0]; if (s?.script && s.checks.length === 0) early = true } })
    expect(early).toBe(true)
  })
  it('keeps the video of a short that needs attention, so it can be watched', async () => {
    const p = makeFakeProviders({ failScripts: 'always' })
    const saved: string[] = []
    p.storage.put = async (k) => { saved.push(k) }
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(saved).toEqual([r.shorts[0]!.videoKey])
  })
  it("puts the user's notes into the script request when remaking", async () => {
    const p = makeFakeProviders()
    const asked: string[] = []
    const json = p.llm.json
    p.llm.json = (async (o: Parameters<typeof json>[0]) => { if (o.task === 'script') asked.push(o.prompt); return json(o) }) as typeof json
    const first = await runPipeline(profile, makeFakeProviders(), { ...base, n: 1 })
    const s = await remakeShort(profile, first.shorts[0]!.topic, p, { capUsdPerShort: 1.2, recentFingerprints: [], notes: 'Stronger first line' })
    expect(s.state).toBe('ready')
    expect(asked[0]).toContain('Stronger first line')
  })
  it('returns fewer shorts when topics are banned', async () => {
    const r = await runPipeline({ ...profile, bannedTopics: ['idea'] }, makeFakeProviders(), base)
    expect(r.shorts).toEqual([])
  })
})
