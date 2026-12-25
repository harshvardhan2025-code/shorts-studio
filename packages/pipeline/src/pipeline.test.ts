import { describe, it, expect } from 'vitest'
import { makeFakeProviders } from '@shorts/providers'
import { usageItem } from '@shorts/core'
import { STOPPED_BY_USER, mapLimit, remakeShort, runPipeline, type Profile } from './pipeline'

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
  it('asks afterTopics before making anything, and makes only the topics it returns, in that order', async () => {
    let seen: { topics: number; selected: number } | undefined
    const r = await runPipeline(profile, makeFakeProviders(), { ...base, afterTopics: async ({ topics, selected }) => { seen = { topics: topics.length, selected: selected.length }; return [topics[2]!, topics[0]!] } })
    expect(seen).toEqual({ topics: 3, selected: 3 })
    expect(r.shorts.map((s) => s.topic.id)).toEqual(['t3', 't1'])
    expect(r.selected.map((t) => t.id)).toEqual(['t3', 't1'])
  })
  it('never makes more shorts than n, and stops cleanly when afterTopics returns nothing', async () => {
    const more = await runPipeline(profile, makeFakeProviders(), { ...base, n: 1, afterTopics: async ({ topics }) => topics })
    expect(more.shorts).toHaveLength(1)
    const none = await runPipeline(profile, makeFakeProviders(), { ...base, afterTopics: async () => [] })
    expect(none.shorts).toHaveLength(0)
    expect(none.stopped).toMatch(/stopped the run/)
  })
  it('stops between steps when asked: the short being made is marked stopped and nothing after it starts', async () => {
    const log: string[] = []
    // Stop as soon as the second short starts its voice.
    const r = await runPipeline(profile, makeFakeProviders(), { ...base, log: (m) => log.push(m), shouldStop: () => log.includes('short-t2 script ready') })
    expect(r.stoppedKind).toBe('user')
    expect(r.shorts.map((s) => [s.topic.id, s.state])).toEqual([['t1', 'ready'], ['t2', 'failed']])
    expect(r.shorts[1]!.error).toBe(STOPPED_BY_USER)
    expect(r.shorts[1]!.script).toBeDefined()
  })
  it('continues a stopped run: no discovery, keeps the finished short, and starts a written short at the voice', async () => {
    const log: string[] = []
    const first = await runPipeline(profile, makeFakeProviders(), { ...base, log: (m) => log.push(m), shouldStop: () => log.includes('short-t2 script ready') })
    const stopped = first.shorts[1]!
    const again: string[] = []
    const r = await runPipeline(profile, makeFakeProviders(), {
      ...base, log: (m) => again.push(m),
      resume: { result: { ...first, shorts: [first.shorts[0]!] }, topics: first.selected.slice(1), scripts: { t2: stopped.script! } },
    })
    expect(again).not.toContain('discover')
    expect(again).not.toContain('short-t2 script')
    expect(again).toContain('short-t2 voice')
    expect(r.stopped).toBeUndefined()
    expect(r.shorts.map((s) => [s.topic.id, s.state])).toEqual([['t1', 'ready'], ['t2', 'ready'], ['t3', 'ready']])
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
  it('keeps the length of each scene on the script, in scene order, as long as its voice', async () => {
    const p = makeFakeProviders()
    let seen: { scenes?: { durationS: number }[] } | undefined
    p.images = { generate: async () => ({ file: new Uint8Array([1]), usd: 0.002 }) }
    const render = p.renderer.render
    p.renderer.render = async (i) => { seen = i; return render(i) }
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    const secs = r.shorts[0]!.script!.sceneSeconds!
    expect(secs).toHaveLength(r.shorts[0]!.script!.beats.length)
    expect(secs).toEqual(seen!.scenes!.map((x) => +x.durationS.toFixed(2)))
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
  it('writes the script in the topic format: a narrator and no cast for news, a story for a topic with no format', async () => {
    const p = makeFakeProviders()
    const asked: string[] = []
    const json = p.llm.json
    p.llm.json = (async (o: Parameters<typeof json>[0]) => { if (o.task === 'script') asked.push(o.prompt); return json(o) }) as typeof json
    const first = await runPipeline(profile, makeFakeProviders(), { ...base, n: 1 })
    const topic = first.shorts[0]!.topic
    await remakeShort(profile, { ...topic, kind: 'news' }, p, { capUsdPerShort: 1.2, recentFingerprints: [] })
    await remakeShort(profile, topic, p, { capUsdPerShort: 1.2, recentFingerprints: [] })
    expect(asked[0]).toContain('Format: news.')
    expect(asked[0]).toContain('No invented characters, no jokes')
    expect(asked[1]).toContain('Format: story.')
  })
  it('returns fewer shorts when topics are banned', async () => {
    const r = await runPipeline({ ...profile, bannedTopics: ['idea'] }, makeFakeProviders(), base)
    expect(r.shorts).toEqual([])
  })
})

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

describe('mapLimit', () => {
  it('keeps the order of the items, however long each takes', async () => {
    const r = await mapLimit([30, 5, 15], 3, async (ms, i) => { await later(ms); return `${i}:${ms}` })
    expect(r).toEqual(['0:30', '1:5', '2:15'])
  })
  it('never runs more than the limit at once', async () => {
    let now = 0, peak = 0
    await mapLimit(Array.from({ length: 8 }, (_, i) => i), 3, async () => { now++; peak = Math.max(peak, now); await later(5); now-- })
    expect(peak).toBe(3)
  })
  it('on a failure starts nothing new, lets running calls finish, and throws the first error', async () => {
    const started: number[] = [], finished: number[] = []
    await expect(mapLimit([0, 1, 2, 3, 4, 5], 2, async (i) => {
      started.push(i)
      if (i === 1) { await later(5); throw new Error('boom') }
      await later(20); finished.push(i)
    })).rejects.toThrow('boom')
    // Item 0 was already running and finishes; nothing after the failure starts.
    expect(started).toEqual([0, 1])
    expect(finished).toEqual([0])
  })
  it('handles an empty list and a limit below 1', async () => {
    expect(await mapLimit([], 3, async () => 1)).toEqual([])
    expect(await mapLimit([1, 2], 0, async (x) => x)).toEqual([1, 2])
  })
})

describe('parallel scene work', () => {
  const peakOf = () => { const s = { now: 0, peak: 0 }; return { s, enter: () => { s.now++; s.peak = Math.max(s.peak, s.now) }, leave: () => { s.now-- } } }
  it('voices scenes side by side but keeps them in script order', async () => {
    const p = makeFakeProviders()
    const t = peakOf()
    const speak = p.tts.speak
    p.tts.speak = async (text, v, l) => {
      t.enter()
      // The first scene is the slowest, so a wrong order would show.
      await later(text.includes('word1x0') ? 30 : 5)
      const r = await speak(text, v, l); t.leave(); return r
    }
    let seen: { scenes?: { audio: Uint8Array }[] } | undefined
    const render = p.renderer.render
    p.renderer.render = async (i) => { seen = i; return render(i) }
    p.images = { generate: async () => ({ file: new Uint8Array([1]), usd: 0.002 }) }
    const r = await runPipeline(profile, p, { ...base, n: 1, concurrency: { voice: 3 } })
    expect(r.shorts[0]!.state).toBe('ready')
    expect(t.s.peak).toBeGreaterThan(1)
    expect(t.s.peak).toBeLessThanOrEqual(3)
    expect(seen!.scenes).toHaveLength(r.shorts[0]!.script!.beats.length)
  })
  it('one voice at a time when asked', async () => {
    const p = makeFakeProviders()
    const t = peakOf()
    const speak = p.tts.speak
    p.tts.speak = async (...a) => { t.enter(); await later(3); const r = await speak(...a); t.leave(); return r }
    await runPipeline(profile, p, { ...base, n: 1, concurrency: { voice: 1 } })
    expect(t.s.peak).toBe(1)
  })
  it('makes pictures side by side, in scene order, and records every call', async () => {
    const p = makeFakeProviders()
    const t = peakOf()
    let n = 0
    p.images = { generate: async () => { t.enter(); const id = ++n; await later(id === 1 ? 25 : 3); t.leave(); return { file: new Uint8Array([id]), usd: 0.002 } } }
    let seen: { scenes?: { image?: Uint8Array }[] } | undefined
    const render = p.renderer.render
    p.renderer.render = async (i) => { seen = i; return render(i) }
    const r = await runPipeline(profile, p, { ...base, n: 1, concurrency: { images: 4 } })
    expect(t.s.peak).toBeGreaterThan(1)
    expect(seen!.scenes!.map((s) => s.image![0])).toEqual(seen!.scenes!.map((_, i) => i + 1))
    expect(r.shorts[0]!.costUsd).toBeGreaterThan(0.002 * seen!.scenes!.length - 1e-9)
  })
  it('makes Pro clips side by side and stays under the per-short cap', async () => {
    const p = makeFakeProviders()
    const t = peakOf()
    p.sceneClips = { generate: async () => { t.enter(); await later(10); t.leave(); return { file: new Uint8Array([2]), usd: 0.1 } } }
    const r = await runPipeline(profile, p, { ...base, n: 1, pro: 1, capUsdPerShort: 2, concurrency: { clips: 4 } })
    expect(r.shorts[0]!.error).toBeUndefined()
    expect(r.shorts[0]!.costUsd).toBeGreaterThanOrEqual(0.1 * r.shorts[0]!.script!.beats.length - 1e-9)
    expect(t.s.peak).toBeGreaterThan(1)
    expect(t.s.peak).toBeLessThanOrEqual(4)
  })
  it('a clip that fails stops the other clips from starting and fails the short, with the paid ones still counted', async () => {
    const p = makeFakeProviders()
    let calls = 0
    p.sceneClips = { generate: async () => { const i = ++calls; await later(5); if (i === 2) throw new Error('model busy'); return { file: new Uint8Array([2]), usd: 0.1 } } }
    const r = await runPipeline(profile, p, { ...base, n: 1, pro: 1, retries: 1, capUsdPerShort: 2, concurrency: { clips: 2 } })
    expect(r.shorts[0]!.state).toBe('failed')
    expect(r.shorts[0]!.error).toMatch(/model busy/)
    expect(calls).toBeLessThan(6)
    expect(r.shorts[0]!.costUsd).toBeGreaterThanOrEqual(0.1)
  })
})

describe('script clarity pass', () => {
  /** Counts the calls to each LLM task and lets a test decide what the clarity reader and the writer say. */
  function watched(clarity: () => unknown) {
    const p = makeFakeProviders()
    const prompts: { task: string; prompt: string }[] = []
    const json = p.llm.json
    p.llm.json = (async (o: { task: string; prompt: string; schema: { parse: (x: unknown) => unknown } }) => {
      prompts.push({ task: o.task, prompt: o.prompt })
      if (o.task === 'clarity') return { data: o.schema.parse(clarity()), usd: 0.001 }
      return json(o as never)
    }) as typeof p.llm.json
    return { p, prompts }
  }
  const scripts = <T extends { task: string }>(prompts: T[]) => prompts.filter((x) => x.task === 'script')

  it('keeps a clear script: one script call, one read', async () => {
    const { p, prompts } = watched(() => ({ clear: true, problems: [] }))
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(scripts(prompts)).toHaveLength(1)
    expect(prompts.filter((x) => x.task === 'clarity')).toHaveLength(1)
    expect(r.shorts[0]!.state).toBe('ready')
  })
  it('rewrites once when the script is hard to follow, telling the writer what to fix and showing the draft', async () => {
    const { p, prompts } = watched(() => ({ clear: false, problems: ['"word1x0" line is too long', 'no example'] }))
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    const s = scripts(prompts)
    expect(s).toHaveLength(2)
    expect(s[0]!.prompt).not.toContain('hard to follow')
    expect(s[1]!.prompt).toContain('hard to follow')
    expect(s[1]!.prompt).toContain('no example')
    expect(s[1]!.prompt).toContain('word1x0')
    // The rewrite is not read again, so a script is rewritten at most once per writing.
    expect(prompts.filter((x) => x.task === 'clarity')).toHaveLength(1)
    expect(r.shorts[0]!.state).toBe('ready')
  })
  it('does not rewrite when the reader says not clear but gives nothing to fix', async () => {
    const { p, prompts } = watched(() => ({ clear: false, problems: [] }))
    await runPipeline(profile, p, { ...base, n: 1 })
    expect(scripts(prompts)).toHaveLength(1)
  })
  it('a reader that fails never fails the short', async () => {
    const { p, prompts } = watched(() => { throw new Error('model busy') })
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(scripts(prompts)).toHaveLength(1)
    expect(r.shorts[0]!.state).toBe('ready')
  })
  it('keeps the first draft when the rewrite fails', async () => {
    const { p, prompts } = watched(() => ({ clear: false, problems: ['too abstract'] }))
    const write = p.llm.json
    let scriptCalls = 0
    p.llm.json = (async (o: { task: string }) => {
      if (o.task === 'script' && ++scriptCalls > 1) throw new Error('model busy')
      return write(o as never)
    }) as typeof p.llm.json
    const r = await runPipeline(profile, p, { ...base, n: 1, retries: 1 })
    expect(prompts.filter((x) => x.task === 'clarity')).toHaveLength(1)
    expect(r.shorts[0]!.state).toBe('ready')
    expect(r.shorts[0]!.script).toBeDefined()
  })
  it('is charged to the same short and counts toward its cap', async () => {
    const { p } = watched(() => ({ clear: true, problems: [] }))
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    // fake script 0.01 + fake policy 0.01 + clarity 0.001 + media
    expect(r.shorts[0]!.costUsd).toBeGreaterThan(0.02)
  })
})

describe('lengthPlan', () => {
  it('turns a target length into beats, words and the accepted length range', async () => {
    const { lengthPlan } = await import('./pipeline')
    expect(lengthPlan(15)).toEqual({ beats: 3, wordsMin: 30, wordsMax: 35, minS: 9, maxS: 24 })
    expect(lengthPlan(30).beats).toBe(6)
    expect(lengthPlan(1).beats).toBe(2)
    expect(lengthPlan(500).beats).toBe(8)
  })
})

describe('length raised when the script is headings', () => {
  function fragmentsFirst() {
    const p = makeFakeProviders()
    const prompts: string[] = []
    const json = p.llm.json
    p.llm.json = (async (o: Parameters<typeof json>[0]) => {
      const r = await json(o)
      if (o.task === 'script') {
        prompts.push(o.prompt)
        // The first draft is a list of headings, as seen at 15 s on 23 Dec 2026.
        if (prompts.length === 1) (r.data as { beats: { text: string }[] }).beats.forEach((b, i) => { b.text = ['Stamp duty, repairs.', 'Rent fees.', 'Both ₹30,000.'][i % 3]! })
      }
      return r
    }) as typeof json
    return { p, prompts }
  }
  it('a 15 s draft of headings is rewritten for 30 s, and the short says so', async () => {
    const { p, prompts } = fragmentsFirst()
    const log: string[] = []
    const r = await runPipeline(profile, p, { ...base, n: 1, lengthS: 15, log: (m) => log.push(m) })
    expect(prompts).toHaveLength(2)
    expect(prompts[0]).toContain('about 15 seconds')
    expect(prompts[1]).toContain('about 30 seconds')
    expect(prompts[1]).toMatch(/did not fit in 15 seconds/)
    expect(r.shorts[0]!.script?.targetS).toBe(30)
    expect(log.some((m) => m.includes('length 15 s → 30 s'))).toBe(true)
  })
  it('a chosen length of 30 s or more is never raised, and full sentences are not raised at all', async () => {
    const at30 = fragmentsFirst()
    const r = await runPipeline(profile, at30.p, { ...base, n: 1, lengthS: 30 })
    expect(r.shorts[0]!.script?.targetS).toBeUndefined()
    expect(at30.prompts[1]).toContain('about 30 seconds')
    const fine = await runPipeline(profile, makeFakeProviders(), { ...base, n: 1, lengthS: 15 })
    expect(fine.shorts[0]!.script?.targetS).toBeUndefined()
  })
})

describe('comprehension test', () => {
  function watched(summary: () => unknown, match: () => unknown) {
    const p = makeFakeProviders()
    const calls: { task: string; prompt: string }[] = []
    const json = p.llm.json
    p.llm.json = (async (o: { task: string; prompt: string; schema: { parse: (x: unknown) => unknown } }) => {
      calls.push({ task: o.task, prompt: o.prompt })
      if (o.task === 'summary') return { data: o.schema.parse(summary()), usd: 0.001 }
      if (o.task === 'match') return { data: o.schema.parse(match()), usd: 0.001 }
      return json(o as never)
    }) as typeof p.llm.json
    return { p, calls }
  }
  const scriptCalls = <T extends { task: string }>(c: T[]) => c.filter((x) => x.task === 'script')

  it('a viewer who understood: one summary, one comparison, one script', async () => {
    const { p, calls } = watched(() => ({ summary: 'About saving money.', hookAnswered: true }), () => ({ match: true, gap: '' }))
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(calls.filter((c) => c.task === 'summary')).toHaveLength(1)
    expect(calls.filter((c) => c.task === 'match')).toHaveLength(1)
    expect(scriptCalls(calls)).toHaveLength(1)
    expect(r.shorts[0]!.state).toBe('ready')
  })
  it('the reader sees only the spoken words, never the topic', async () => {
    const { p, calls } = watched(() => ({ summary: 's', hookAnswered: true }), () => ({ match: true, gap: '' }))
    await runPipeline(profile, p, { ...base, n: 1 })
    const summary = calls.find((c) => c.task === 'summary')!
    expect(summary.prompt).toContain('word1x0')
    expect(summary.prompt).not.toMatch(/budget|recipes|angle/i)
  })
  it('an unanswered hook sends one rewrite saying so', async () => {
    const { p, calls } = watched(() => ({ summary: 'A lantern at a stop.', hookAnswered: false }), () => ({ match: true, gap: '' }))
    await runPipeline(profile, p, { ...base, n: 1 })
    const s = scriptCalls(calls)
    expect(s).toHaveLength(2)
    expect(s[1]!.prompt).toContain('never answers')
  })
  it('a summary that does not match the topic sends the gap and what the viewer understood to the rewrite', async () => {
    const { p, calls } = watched(() => ({ summary: 'Two phone fans argue.', hookAnswered: true }), () => ({ match: false, gap: 'Beat 4 jumps to logging off with no link.' }))
    await runPipeline(profile, p, { ...base, n: 1 })
    const s = scriptCalls(calls)
    expect(s).toHaveLength(2)
    expect(s[1]!.prompt).toContain('Two phone fans argue.')
    expect(s[1]!.prompt).toContain('Beat 4 jumps to logging off')
  })
  it('a mismatch with nothing to fix does not rewrite', async () => {
    const { p, calls } = watched(() => ({ summary: 'x', hookAnswered: true }), () => ({ match: false, gap: '' }))
    await runPipeline(profile, p, { ...base, n: 1 })
    expect(scriptCalls(calls)).toHaveLength(1)
  })
  it('readers that fail never fail the short', async () => {
    const { p, calls } = watched(() => { throw new Error('busy') }, () => { throw new Error('busy') })
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(scriptCalls(calls)).toHaveLength(1)
    expect(r.shorts[0]!.state).toBe('ready')
  })
  it('the free lint alone can trigger the rewrite, and the rewrite is not checked again', async () => {
    const p = makeFakeProviders()
    const calls: { task: string; prompt: string }[] = []
    const json = p.llm.json
    p.llm.json = (async (o: { task: string; prompt: string }) => {
      calls.push({ task: o.task, prompt: o.prompt })
      const r = await json(o as never)
      if (o.task === 'script' && calls.filter((c) => c.task === 'script').length === 1) {
        const d = r.data as { hook: string }
        d.hook = 'A tiny bird came back carrying a secret'
      }
      return r
    }) as typeof p.llm.json
    await runPipeline(profile, p, { ...base, n: 1 })
    const s = scriptCalls(calls)
    expect(s).toHaveLength(2)
    expect(s[1]!.prompt).toContain('teases a secret')
    expect(calls.filter((c) => c.task === 'summary')).toHaveLength(1)
  })
})

describe('safety check before anything paid', () => {
  function watched(policy: () => unknown) {
    const p = makeFakeProviders()
    const calls: { task: string; prompt: string }[] = []
    const json = p.llm.json
    p.llm.json = (async (o: { task: string; prompt: string; schema: { parse: (x: unknown) => unknown } }) => {
      calls.push({ task: o.task, prompt: o.prompt })
      if (o.task === 'policy') return { data: o.schema.parse(policy()), usd: 0.001 }
      return json(o as never)
    }) as typeof p.llm.json
    let speaks = 0
    const speak = p.tts.speak
    p.tts.speak = (async (...a: Parameters<typeof speak>) => { speaks++; return speak(...a) }) as typeof p.tts.speak
    return { p, calls, speaks: () => speaks }
  }
  it('asks once, on the script, when it is fine: no second ask after the render', async () => {
    const { p, calls } = watched(() => ({ ok: true }))
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(calls.filter((c) => c.task === 'policy')).toHaveLength(1)
    expect(r.shorts[0]!.state).toBe('ready')
  })
  it('a rejected script is rewritten once with the reason, then checked again', async () => {
    let n = 0
    const { p, calls } = watched(() => (++n === 1 ? { ok: false, reason: 'tells the viewer what to buy' } : { ok: true }))
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    const s = calls.filter((c) => c.task === 'script')
    expect(s.at(-1)!.prompt).toContain('tells the viewer what to buy')
    expect(calls.filter((c) => c.task === 'policy')).toHaveLength(2)
    expect(r.shorts[0]!.state).toBe('ready')
  })
  it('a script that is still rejected stops the short before any voice is paid for', async () => {
    const { p, speaks } = watched(() => ({ ok: false, reason: 'financial advice' }))
    const r = await runPipeline(profile, p, { ...base, n: 1 })
    expect(r.shorts[0]!.state).toBe('failed')
    expect(r.shorts[0]!.error).toMatch(/Nothing was spent on voice/)
    expect(r.shorts[0]!.error).toMatch(/financial advice/)
    expect(speaks()).toBe(0)
    expect(r.shorts[0]!.script).toBeDefined()
  })
})

describe('script style reaches the pictures', () => {
  it('passes the writer\'s style to every picture call and keeps it in the cache key', async () => {
    const p = makeFakeProviders()
    const styles: (string | undefined)[] = []
    p.images = { generate: async (_prompt, o) => { styles.push(o.style); return { file: new Uint8Array([1, 2, 3]), usd: 0.001, usage: [] } } }
    const json = p.llm.json
    p.llm.json = (async (o: { task: string }) => {
      const r = await json(o as never)
      if (o.task === 'script') (r.data as { style?: string }).style = 'clean realistic photo, soft light'
      return r
    }) as typeof p.llm.json
    await runPipeline(profile, p, { ...base, n: 1 })
    expect(styles.length).toBeGreaterThan(0)
    expect(new Set(styles)).toEqual(new Set(['clean realistic photo, soft light']))
  })
})
