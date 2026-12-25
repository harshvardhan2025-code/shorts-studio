import { describe, expect, it, vi } from 'vitest'
import { confidenceOf, copiesATitle, rankTopics } from './rank'
import { isAiMade } from './ai'
import { parseTrends } from './trends'
import { extractJsonText, makeGemini } from './gemini'
import { explore, readableTitle } from './explore'
import { formatsFor, TOPIC_KINDS } from '@shorts/core'
import { CLARITY_CHECK, CLARITY_RULES, SCRIPT_RULES, patternFor, tidyHashtags, withExplore } from './providers'
import { FORMAT_SCRIPT_RULES } from '@shorts/prompts'
import { makeFakeProviders } from '@shorts/providers'
import { z } from 'zod'
import type { Brain, Video, VideoSource } from './types'

const video = (id: string, channel: string, over: Partial<Video> = {}): Video => ({
  id, title: `title ${id}`, channelId: channel, channel, views: 10000, subs: 1000, ageDays: 2, seconds: 40, ...over,
})
const group = (title: string, videoIds: string[], over = {}) => ({ title, angle: 'a', hook: 'h', fit: 'high' as const, fitReason: 'fits', kind: 'story' as const, timely: null, videoIds, ...over })

describe('confidence', () => {
  it('counts different channels', () => {
    expect([confidenceOf(3), confidenceOf(2), confidenceOf(1)]).toEqual(['High', 'Medium', 'Low'])
  })
})

describe('rankTopics', () => {
  const videos = [video('a', 'c1'), video('b', 'c2'), video('c', 'c3'), video('d', 'c4', { views: 900000 })]
  it('puts more channels first, ignores unknown ids and drops topics with no evidence', () => {
    const out = rankTopics([group('solo', ['d']), group('wide', ['a', 'b', 'c', 'zzz']), group('invented', ['nope'])], videos, { banned: [], trends: [], done: [] })
    expect(out.map((t) => t.title)).toEqual(['wide', 'solo'])
    expect(out[0]!.confidence).toBe('High')
    expect(out[0]!.evidence).toHaveLength(3)
  })
  it('drops banned and already-made topics', () => {
    const out = rankTopics([group('a war story', ['a']), group('Old One', ['b']), group('fine', ['c'])], videos, { banned: ['war'], trends: [], done: ['old one'] })
    expect(out.map((t) => t.title)).toEqual(['fine'])
  })
  it('only accepts a timely note that is really in the trends list, and ranks it ahead within the same confidence', () => {
    const out = rankTopics([group('big', ['d']), group('news', ['a'], { timely: 'zoo tiger' }), group('fake', ['b'], { timely: 'made up' })], videos, { banned: [], trends: [{ term: 'zoo tiger', headline: '' }], done: [] })
    expect(out[0]!.title).toBe('news')
    expect(out.find((t) => t.title === 'fake')!.timely).toBeNull()
  })
})

describe('parseTrends', () => {
  it('reads term and headline', () => {
    const xml = '<rss><item><title>l&amp;t share</title><ht:news_item><ht:news_item_title>Price up</ht:news_item_title></ht:news_item></item></rss>'
    expect(parseTrends(xml)).toEqual([{ term: 'l&t share', headline: 'Price up' }])
  })
})

describe('hashtags', () => {
  it('splits hashtags the model squashed into one string', () => {
    expect(tidyHashtags(["#Wildlife','#NatureLovers','#AnimalParents"])).toEqual(['#Wildlife', '#NatureLovers', '#AnimalParents'])
    expect(tidyHashtags(['शेर', '#शेर', 'a b'])).toEqual(['#शेर', '#a', '#b'])
    expect(tidyHashtags(Array.from({ length: 12 }, (_, i) => 'h' + i))).toHaveLength(8)
  })
})

describe('gemini fallback models', () => {
  const ok = { steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"a":1}' }] }] }
  const daily = 'Rate limit exceeded for model x (limit: 20 requests per day on Free Tier).'
  /** A client whose replies depend on the model asked for. */
  function client(replies: Record<string, { status: number; message?: string }>) {
    const asked: string[] = []
    const waits: number[] = []
    const f = async (_url: string, init: RequestInit) => {
      const model = JSON.parse(init.body as string).model as string
      asked.push(model)
      const r = replies[model] ?? { status: 200 }
      return new Response(JSON.stringify(r.status === 200 ? ok : { error: { message: r.message ?? 'nope' } }), { status: r.status })
    }
    const g = makeGemini({ apiKey: 'k', model: 'a', fallbacks: ['b', 'c'], fetch: f as unknown as typeof fetch, sleep: async (ms) => { waits.push(ms) }, log: () => {} })
    return { g, asked, waits }
  }

  it('switches at once on a daily limit and skips that model afterwards', async () => {
    const { g, asked, waits } = client({ a: { status: 429, message: daily } })
    expect(await g.json('hi', {})).toEqual({ a: 1 })
    expect(await g.json('hi', {})).toEqual({ a: 1 })
    expect(asked).toEqual(['a', 'b', 'b'])
    expect(waits).toEqual([])
  })

  it('retries a busy model before moving on, and tries it again next time', async () => {
    const { g, asked, waits } = client({ a: { status: 503 } })
    await g.json('hi', {})
    expect(asked).toEqual(['a', 'a', 'a', 'a', 'b'])
    expect(waits).toHaveLength(3)
    await g.json('hi', {})
    expect(asked[5]).toBe('a')
  })

  it('moves past a model that does not exist, but not past a bad request', async () => {
    const missing = client({ a: { status: 404 } })
    await missing.g.json('hi', {})
    expect(missing.asked).toEqual(['a', 'b'])
    const bad = client({ a: { status: 400, message: 'bad' } })
    await expect(bad.g.json('hi', {})).rejects.toThrow('bad')
    expect(bad.asked).toEqual(['a'])
  })

  it('names every model and its reason when all fail', async () => {
    const { g } = client({ a: { status: 429, message: daily }, b: { status: 429, message: daily }, c: { status: 404, message: 'gone' } })
    await expect(g.json('hi', {})).rejects.toThrow(/a: .*per day.*b: .*per day.*c: gone/)
    await expect(g.json('hi', {})).rejects.toThrow(/a: .*per day.*b: .*per day.*c: gone/)
  })
})

describe('gemini timeouts', () => {
  it('moves to the next model when one times out or the connection drops', async () => {
    const asked: string[] = []
    const ok = { steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"a":1}' }] }] }
    const f = async (_url: string, init: RequestInit) => {
      const model = JSON.parse(init.body as string).model as string
      asked.push(model)
      if (model === 'a') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      return new Response(JSON.stringify(ok), { status: 200 })
    }
    const g = makeGemini({ apiKey: 'k', model: 'a', fallbacks: ['b'], fetch: f as unknown as typeof fetch, sleep: async () => {}, log: () => {} })
    expect(await g.json('hi', {})).toEqual({ a: 1 })
    expect(asked).toEqual(['a', 'b'])
  })
})

describe('gemini usage', () => {
  const reply = (model: string) => new Response(JSON.stringify({
    model, steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":true,"reason":""}' }] }],
    usage: { total_input_tokens: 100, total_output_tokens: 20, total_thought_tokens: 30 },
  }), { status: 200 })
  const gemini = () => makeGemini({ apiKey: 'k', model: 'gemini-3.8-flash', fallbacks: [], fetch: (async () => reply('gemini-3.8-flash')) as unknown as typeof fetch, log: () => {} })

  it('reports tokens per answered call once, counting thinking as output', async () => {
    const g = gemini()
    await g.json('hi', {})
    expect(g.drainUsage!()).toEqual([{ model: 'gemini-3.8-flash', inputTokens: 100, outputTokens: 50 }])
    expect(g.drainUsage!()).toEqual([])
  })

  it('a script or policy answer carries its input and output tokens as usage', async () => {
    const p = withExplore(makeFakeProviders(), {
      profile: { niche: 'n', audience: 'a', tone: 't', language: 'hi', keywords: [], bannedTopics: [] },
      gemini: gemini(), source: {} as VideoSource, trends: async () => [], ownChannelId: 'UC', done: [],
    })
    const r = await p.llm.json({ task: 'policy', system: 's', prompt: 'p', schema: z.object({ ok: z.boolean(), reason: z.string().optional() }), model: 'fast' })
    expect(r.usage!.map((u) => [u.step, u.unit, u.units])).toEqual([['policy', 'input_tokens', 100], ['policy', 'output_tokens', 50]])
    expect(r.usd).toBeCloseTo((100 * 0.75 + 50 * 3.75) / 1e6, 12)
  })
})

describe('which scripts follow the learned structure', () => {
  const brief = (kind: keyof typeof FORMAT_SCRIPT_RULES) => `Title: x\n${FORMAT_SCRIPT_RULES[kind]}`
  it('gives it only to scripts in the format it was learned from', () => {
    expect(patternFor({ pattern: 'P', patternKind: 'tips' }, brief('tips'))).toBe('P')
    expect(patternFor({ pattern: 'P', patternKind: 'tips' }, brief('story'))).toBeNull()
    expect(patternFor({ pattern: 'P', patternKind: 'story' }, brief('news'))).toBeNull()
  })
  it('treats an older run without a format as a story pattern, and no pattern as none', () => {
    expect(patternFor({ pattern: 'P' }, brief('story'))).toBe('P')
    expect(patternFor({ pattern: 'P' }, brief('explainer'))).toBeNull()
    expect(patternFor({ pattern: null, patternKind: 'tips' }, brief('tips'))).toBeNull()
    expect(patternFor(undefined, brief('tips'))).toBeNull()
  })
})

describe('how a topic is told (delivery)', () => {
  it('asks the writer to choose narrated, dialogue or mixed from the topic, and not to default to narration for characters who talk', () => {
    expect(SCRIPT_RULES).toMatch(/delivery: choose how this topic is told/)
    expect(SCRIPT_RULES).toMatch(/"dialogue".*"mixed"/s)
    expect(SCRIPT_RULES).toMatch(/do not default to "narrated"/)
    expect(SCRIPT_RULES).toMatch(/speaker must also be in that beat/)
  })
})

describe('script clarity', () => {
  it('the script rules ask for spoken, relatable writing, and Hindi as people speak it', () => {
    expect(SCRIPT_RULES).toContain(CLARITY_RULES)
    expect(CLARITY_RULES).toMatch(/12 words/)
    expect(CLARITY_RULES).toMatch(/Hinglish/)
    expect(CLARITY_RULES).toMatch(/relatable/)
    // The word budget the length checks rely on is unchanged.
    expect(SCRIPT_RULES).toContain('60 to 110 spoken words')
  })
  it('a clarity read goes to the model with the check, and is charged as a script step', async () => {
    const asked: string[] = []
    const gem = { json: async (prompt: string) => { asked.push(prompt); return { clear: false, problems: ['line 2 is too long'] } }, drainUsage: () => [{ model: 'gemini-3.8-flash', inputTokens: 10, outputTokens: 5 }] }
    const p = withExplore(makeFakeProviders(), {
      profile: { niche: 'n', audience: 'a', tone: 't', language: 'hi', keywords: [], bannedTopics: [] },
      gemini: gem, source: {} as VideoSource, trends: async () => [], ownChannelId: 'UC', done: [],
    })
    const r = await p.llm.json({ task: 'clarity', system: 'Hindi, kids.', prompt: 'line one\nline two', schema: z.object({ clear: z.boolean(), problems: z.array(z.string()).default([]) }), model: 'fast' })
    expect(r.data).toEqual({ clear: false, problems: ['line 2 is too long'] })
    expect(asked[0]).toContain(CLARITY_CHECK)
    expect(asked[0]).toContain('line two')
    expect(r.usage!.every((u) => u.step === 'script')).toBe(true)
  })
})

describe('gemini client', () => {
  it('reads model output from the steps array and strips code fences', () => {
    const body = { steps: [{ type: 'thought', content: [{ type: 'text', text: 'hmm' }] }, { type: 'model_output', content: [{ type: 'text', text: '```json\n{"a":1}\n```' }] }] }
    expect(extractJsonText(body)).toBe('{"a":1}')
  })
  it('waits and retries when the model is busy, but not for a bad request', async () => {
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status })
    const busy = vi.fn().mockResolvedValueOnce(reply(503, { error: { message: 'high demand' } })).mockResolvedValueOnce(reply(200, { output_text: '{"a":1}' }))
    const waits: number[] = []
    const g = makeGemini({ apiKey: 'k', fetch: busy as unknown as typeof fetch, sleep: async (ms) => { waits.push(ms) } })
    await expect(g.json('hi', {})).resolves.toEqual({ a: 1 })
    expect(waits).toHaveLength(1)
    const bad = vi.fn(async () => reply(400, { error: { message: 'bad' } }))
    await expect(makeGemini({ apiKey: 'k', fetch: bad as unknown as typeof fetch, sleep: async () => {} }).json('hi', {})).rejects.toThrow('bad')
    expect(bad).toHaveBeenCalledTimes(1)
  })
  it('sends the key as a header, attaches videos, and reports API errors plainly', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 }))
    const g = makeGemini({ apiKey: 'k', fetch: f as unknown as typeof fetch })
    await expect(g.json('hi', {}, ['https://youtu.be/x'])).rejects.toThrow('API key not valid')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).not.toContain('k=')
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('k')
    expect(JSON.parse(init.body as string).input[1]).toEqual({ type: 'video', uri: 'https://youtu.be/x' })
  })
})

describe('explore', () => {
  const byTerm: Record<string, Video[]> = {
    jungle: [video('a', 'c1'), video('b', 'c2'), video('own', 'me')],
    Josie: [video('c', 'c3')],
  }
  const source = (): VideoSource & { searched: string[] } => {
    const searched: string[] = []
    return { searched, async search(term) { searched.push(term); return byTerm[term] ?? [] } }
  }
  const brain: Brain = {
    async terms() { return ['forest tale'] },
    async names() { return [{ name: 'Josie', videoIds: ['a', 'b'] }, { name: 'Lonely', videoIds: ['a'] }] },
    async group({ videos }) { return [group('family', videos.map((v) => v.id))] },
    async pattern() { return 'hook, struggle, payoff' },
  }
  const profile = { niche: 'animals', audience: 'families', language: 'hi' as const, tone: 'warm', keywords: ['jungle'], bannedTopics: [] }

  it('searches terms, then only names shared by two channels, and excludes the own channel', async () => {
    const s = source()
    const out = await explore({ profile, brain, source: s, trends: async () => [], ownChannelId: 'me', done: [] })
    expect(s.searched).toEqual(['jungle', 'forest tale', 'Josie'])
    expect(out.topics[0]!.evidence.map((e) => e.videoId).sort()).toEqual(['a', 'b', 'c'])
    expect(out.report.pattern).toBe('hook, struggle, payoff')
  })
  it('studies the top topic whatever its format, and records that format', async () => {
    const studied: string[][] = []
    const b: Brain = { ...brain, async group({ videos }) { return [group('how to', ['a', 'b', 'c'], { kind: 'tips' }), group('tale', [videos[0]!.id])] }, async pattern(urls) { studied.push(urls); return 'p' } }
    const out = await explore({ profile: { ...profile, formats: ['tips', 'story'] }, brain: b, source: source(), trends: async () => [], ownChannelId: 'me', done: [] })
    expect(out.topics[0]!.kind).toBe('tips')
    expect(out.report.patternKind).toBe('tips')
    expect(studied[0]!.length).toBeGreaterThan(0)
  })
  it('gives the names step the niche, so a meme character outside it is not searched', async () => {
    const niches: (string | undefined)[] = []
    await explore({ profile, brain: { ...brain, async names(_v, niche) { niches.push(niche); return [] } }, source: source(), trends: async () => [], ownChannelId: 'me', done: [] })
    expect(niches).toEqual(['animals'])
  })
  it('carries on without trends or a structure pattern, and says so', async () => {
    const out = await explore({
      profile, source: source(), ownChannelId: 'me', done: [],
      brain: { ...brain, pattern: async () => { throw new Error('quota') } },
      trends: async () => { throw new Error('down') },
    })
    expect(out.topics).toHaveLength(1)
    expect(out.report.notes.join(' ')).toMatch(/Trends.*structure pattern/is)
  })
  it('fails plainly when nothing is found instead of inventing topics', async () => {
    const empty: VideoSource = { search: async () => [] }
    await expect(explore({ profile, brain, source: empty, trends: async () => [], ownChannelId: 'me', done: [] })).rejects.toThrow(/YouTube had no recent Shorts/)
  })
})

describe('no-niche mode', () => {
  const popularVideos = Array.from({ length: 12 }, (_, n) => video(`t${n}`, `ch${n % 4}`, { title: `bhajan tune ${n}`, views: 500000 - n }))
  const open = { niche: 'whatever is popular in India today', audience: 'everyone', language: 'hi' as const, tone: 'friendly', keywords: [], bannedTopics: [], open: true }
  const seen: { terms: unknown[]; group?: boolean } = { terms: [] }
  const brain: Brain = {
    async terms(profile, popularNow) { seen.terms.push({ open: profile.open, titles: popularNow?.length }); return ['devotional shorts'] },
    async names() { return [] },
    async group({ profile, videos }) { seen.group = profile.open; return [group('naya bhakti geet', videos.map((v) => v.id), { kind: 'music' as const })] },
    async pattern() { return 'p' },
  }

  it('starts from the most viewed Shorts, shows them to the model for terms, and tells the grouping step it is open', async () => {
    const searched: string[] = []
    const source: VideoSource = { search: async (t) => { searched.push(t); return [] }, popular: async () => popularVideos }
    const out = await explore({ profile: open, brain, source, trends: async () => [], ownChannelId: '', done: [] })
    expect(seen.terms).toEqual([{ open: true, titles: 12 }])
    expect(searched).toEqual(['devotional shorts', 'AI animation Hindi'])
    expect(seen.group).toBe(true)
    expect(out.report.terms).toEqual(['Most viewed Shorts in India: 1 day, 1 week, 1 month', 'devotional shorts', 'AI animation Hindi'])
    expect(out.topics[0]!.kind).toBe('music')
    expect(out.topics[0]!.evidence).toHaveLength(12)
  })
  it('uses the normal niche search when too few popular Shorts are found, and says so', async () => {
    seen.terms = []
    const source: VideoSource = { search: async () => popularVideos, popular: async () => popularVideos.slice(0, 3) }
    const out = await explore({ profile: open, brain, source, trends: async () => [], ownChannelId: '', done: [] })
    expect(seen.terms).toEqual([{ open: false, titles: undefined }])
    expect(seen.group).toBe(false)
    expect(out.report.terms).toEqual(['devotional shorts'])
    expect(out.report.notes.join(' ')).toMatch(/Only 3 popular/)
  })
  it('uses the normal search when the popular sample cannot be read', async () => {
    const source: VideoSource = { search: async () => popularVideos, popular: async () => { throw new Error('quota') } }
    const out = await explore({ profile: open, brain, source, trends: async () => [], ownChannelId: '', done: [] })
    expect(out.report.notes.join(' ')).toMatch(/could not be read: quota/)
    expect(out.topics).toHaveLength(1)
  })
  it('is not used for a source that cannot list popular Shorts', async () => {
    seen.terms = []
    const source: VideoSource = { search: async () => popularVideos }
    await explore({ profile: open, brain, source, trends: async () => [], ownChannelId: '', done: [] })
    expect(seen.terms).toEqual([{ open: false, titles: undefined }])
  })
})

describe('niche prompts', () => {
  it('tell the model to drop jokes and memes outside the niche and to search only names inside it', async () => {
    const { PROMPTS } = await import('./brain')
    expect(PROMPTS.group).toMatch(/NOT a fit/)
    expect(PROMPTS.group).toMatch(/only when "meme" is in allowedFormats/)
    expect(PROMPTS.names).toMatch(/only names that belong to that niche/)
  })
  it('ask for specific titles with real names, and keep the wording and plot original', async () => {
    const { PROMPTS } = await import('./brain')
    expect(PROMPTS.group).toMatch(/Real names of products/)
    expect(PROMPTS.group).not.toMatch(/must not reuse the words, names/)
    expect(PROMPTS.groupOpen).not.toMatch(/must not reuse the words, names/)
    expect(PROMPTS.terms).toMatch(/allowedFormats/)
  })
})

describe('formats', () => {
  it('gives a tech niche factual formats and no comedy', () => {
    expect(formatsFor({ niche: 'Tech' })).toEqual(['news', 'explainer', 'review', 'tips'])
    expect(formatsFor({ niche: 'Tech' })).not.toContain('meme')
  })
  it('allows comedy only when the niche or the tone asks for it', () => {
    expect(formatsFor({ niche: 'Comedy' })).toContain('meme')
    expect(formatsFor({ niche: 'Money', tone: 'witty and funny' })).toContain('meme')
    expect(formatsFor({ niche: 'Fitness', tone: 'friendly' })).not.toContain('meme')
  })
  it('keeps stories for story channels and everything in no-niche mode', () => {
    expect(formatsFor({ niche: 'Hindi animal stories for kids' })).toEqual(['story'])
    expect(formatsFor({ niche: 'anything', open: true })).toEqual([...TOPIC_KINDS])
    expect(formatsFor({ niche: 'woodworking' })).toEqual(['explainer', 'tips', 'news', 'story'])
  })
  it('drops a topic in a format the run does not allow, unless nothing else is left', () => {
    const joke = group('Charger jokes', ['a', 'b', 'c'], { kind: 'meme' as const })
    const news = group('iPhone Duo charger explained', ['d'], { kind: 'explainer' as const })
    const all = [video('a', 'c1'), video('b', 'c2'), video('c', 'c3'), video('d', 'c4')]
    const formats = formatsFor({ niche: 'Tech' })
    expect(rankTopics([joke, news], all, { banned: [], trends: [], done: [], formats }).map((t) => t.title)).toEqual(['iPhone Duo charger explained'])
    expect(rankTopics([joke], all, { banned: [], trends: [], done: [], formats }).map((t) => t.title)).toEqual(['Charger jokes'])
  })
  it('tells the model which formats are allowed and what each means', async () => {
    const seen: unknown[] = []
    const gemini = { json: async (prompt: string) => { seen.push(prompt); return { topics: [] } } }
    const { geminiBrain } = await import('./brain')
    await geminiBrain(gemini as never).group({ profile: { niche: 'Tech', audience: 'a', tone: 't', language: 'en', keywords: [], bannedTopics: [] }, videos: [], trends: [], done: [] })
    expect(String(seen[0])).toContain('"allowedFormats":{"news"')
    const allowedJson = String(seen[0]).match(/"allowedFormats":\{[^}]*\}/)![0]
    expect(allowedJson).not.toContain('"meme"')
  })
})

describe('readable titles', () => {
  it('keeps English, Hindi and Hinglish titles and drops other scripts', () => {
    expect(readableTitle('iPhone Duo vs Galaxy Z Fold 8 #shorts')).toBe(true)
    expect(readableTitle('जंगल का राजा 🦁 Funny')).toBe(true)
    expect(readableTitle('iPhoneの充電プラグ詰まりを爪楊枝で解決')).toBe(false)
    expect(readableTitle('iPhone Duo: Тайна 5000-го сгиба 🍎')).toBe(false)
    expect(readableTitle('🔥🔥 100%')).toBe(true)
  })
})
describe('copied titles and poor fits', () => {
  const videos = [video('a', 'c1', { title: 'Jungle Ka Nakli Raja Funny Animal Comedy' }), video('b', 'c2', { title: 'Sher aur chuhe ki dosti' })]
  it('detects a topic title made mostly of one video title', () => {
    expect(copiesATitle('Jungle Ka Nakli Raja', ['Jungle Ka Nakli Raja Funny Animal Comedy'])).toBe(true)
    expect(copiesATitle('जंगल का नकली राजा', ['जंगल का नकली राजा 🦁 | Funny'])).toBe(true)
    expect(copiesATitle('Raja ka naya taaj', ['Jungle Ka Nakli Raja Funny Animal Comedy'])).toBe(false)
    expect(copiesATitle('Raja', ['Raja'])).toBe(false)
  })
  it('does not count a product name shared by several sources as copying', () => {
    const sources = ['How to put a screen protector on iPhone Duo??', 'iPhone Duo hinge test', 'Why the iPhone Duo has no reverse charging']
    expect(copiesATitle('iPhone Duo battery drain fix', sources)).toBe(false)
    expect(copiesATitle('Put a screen protector on iPhone Duo', sources)).toBe(true)
  })
  it('drops a topic that copies its own source and keeps the others', () => {
    const out = rankTopics([group('Jungle Ka Nakli Raja', ['a']), group('Chuhe ka bada sapna', ['b'])], videos, { banned: [], trends: [], done: [] })
    expect(out.map((t) => t.title)).toEqual(['Chuhe ka bada sapna'])
  })
  it('puts a topic that fits the niche ahead of a more popular one that only half fits (a meme in a tech niche)', () => {
    const wide = group('Meme about a cat', ['a', 'b', 'c'], { fit: 'medium' as const, kind: 'meme' as const })
    const onNiche = group('New phone explained', ['d'], { fit: 'high' as const })
    const all = [video('a', 'c1'), video('b', 'c2'), video('c', 'c3'), video('d', 'c4')]
    expect(rankTopics([wide, onNiche], all, { banned: [], trends: [], done: [] }).map((t) => t.title)).toEqual(['New phone explained', 'Meme about a cat'])
    // No-niche mode: "fit" only means easy to make, so popularity still decides.
    expect(rankTopics([wide, onNiche], all, { banned: [], trends: [], done: [], mixAi: true }).map((t) => t.title)[0]).toBe('Meme about a cat')
  })
  it('hides low-fit topics unless nothing else is left', () => {
    const low = group('Alag baat', ['a'], { fit: 'low' as const })
    expect(rankTopics([low, group('Theek baat', ['b'])], videos, { banned: [], trends: [], done: [] }).map((t) => t.title)).toEqual(['Theek baat'])
    expect(rankTopics([low], videos, { banned: [], trends: [], done: [] }).map((t) => t.title)).toEqual(['Alag baat'])
  })
})

describe('windows, AI-made videos and risers', () => {
  const open = { niche: 'x', audience: 'everyone', language: 'hi' as const, tone: 'friendly', keywords: [], bannedTopics: [], open: true }
  const mk = (n: number, over: Partial<Video> = {}) => video(`v${n}`, `ch${n % 5}`, { title: `bhajan ${n}`, views: 50000 + n, ...over })
  const brain: Brain = { terms: async () => ['t'], names: async () => [], group: async ({ videos }) => [group('naya geet', videos.map((v) => v.id))], pattern: async () => 'p' }

  it('reads the day, the week and the month, and keeps a video found in several windows once', async () => {
    const asked: number[] = []
    const same = Array.from({ length: 12 }, (_, n) => mk(n))
    const source: VideoSource = { search: async () => [], popular: async (days) => { asked.push(days); return same } }
    const out = await explore({ profile: open, brain, source, trends: async () => [], ownChannelId: '', done: [] })
    expect(asked).toEqual([1, 7, 30])
    expect(out.report.videoCount).toBe(12)
  })
  it('carries on when one window fails and says which', async () => {
    const same = Array.from({ length: 12 }, (_, n) => mk(n))
    const source: VideoSource = { search: async () => [], popular: async (days) => { if (days === 1) throw new Error('quota'); return same } }
    const out = await explore({ profile: open, brain, source, trends: async () => [], ownChannelId: '', done: [] })
    expect(out.report.notes.join(' ')).toMatch(/last 1 day could not be read: quota/)
    expect(out.topics).toHaveLength(1)
  })
  it('tells the model which videos say they are AI-made', async () => {
    let seen: unknown[] = []
    const vids = Array.from({ length: 12 }, (_, n) => mk(n, n < 3 ? { ai: true } : {}))
    const source: VideoSource = { search: async () => [], popular: async () => vids }
    await explore({ profile: open, brain: { ...brain, group: async (i) => { seen = i.videos; return [] } }, source, trends: async () => [], ownChannelId: '', done: [] }).catch(() => {})
    expect((seen as { ai?: boolean }[]).filter((v) => v.ai).length).toBe(3)
  })
  it('keeps room for fast risers: a day-old video is not crowded out by bigger month-old ones', async () => {
    const old = Array.from({ length: 150 }, (_, n) => mk(n, { views: 9_000_000 - n, ageDays: 25 }))
    const riser = mk(999, { views: 2_000_000, ageDays: 0.5 })
    let seen: { id: string }[] = []
    const source: VideoSource = { search: async () => [], popular: async () => [...old, riser] }
    await explore({ profile: open, brain: { ...brain, group: async (i) => { seen = i.videos; return [] } }, source, trends: async () => [], ownChannelId: '', done: [] }).catch(() => {})
    expect(seen).toHaveLength(150)
    expect(seen.some((v) => v.id === 'v999')).toBe(true)
  })
  it('marks topics backed mostly by AI-made videos', () => {
    const vids = [video('h1', 'c1'), video('a1', 'c3', { ai: true }), video('a2', 'c4', { ai: true }), video('m1', 'c5', { ai: true }), video('m2', 'c6')]
    const ranked = rankTopics([group('human', ['h1']), group('ai made', ['a1', 'a2']), group('half', ['m1', 'm2'])], vids, { banned: [], trends: [], done: [] })
    expect(Object.fromEntries(ranked.map((x) => [x.title, x.aiMade]))).toEqual({ human: false, 'ai made': true, half: true })
  })
  it('mixes AI-made and real topics half and half, AI first, so any number picked is balanced', () => {
    const vids = Array.from({ length: 12 }, (_, n) => video(`x${n}`, `c${n}`, { views: 1_000_000 - n, ai: n < 4 }))
    const gs = vids.map((v, n) => group(`topic ${n}`, [v.id]))
    const mixed = rankTopics(gs, vids, { banned: [], trends: [], done: [], mixAi: true })
    expect(mixed.slice(0, 6).map((x) => x.aiMade)).toEqual([true, false, true, false, true, false])
    // Three picked: two AI-made and one real. Four AI-made topics run out first; the rest are real.
    expect(mixed.slice(0, 3).filter((x) => x.aiMade)).toHaveLength(2)
    expect(mixed).toHaveLength(12)
    expect(mixed.slice(8).every((x) => !x.aiMade)).toBe(true)
  })
  it('reads AI from what the creator wrote, not from words that only contain "ai"', () => {
    expect(isAiMade('Jungle Ka Nakli Raja', 'A.K.P. AI CARTOON')).toBe(true)
    expect(isAiMade('story #aicartoon #shorts')).toBe(true)
    expect(isAiMade('made with Veo 3')).toBe(true)
    expect(isAiMade('Ye kaisa hai said Rai', 'Maine Ram naam')).toBe(false)
  })
})

describe('the user\'s idea', () => {
  it('the search-term and topic prompts say what to do with profile.idea, and call it a subject, not an instruction', async () => {
    const { PROMPTS } = await import('./brain')
    for (const k of ['terms', 'termsOpen', 'group', 'groupOpen'] as const) {
      expect(PROMPTS[k], k).toMatch(/profile\.idea/)
      expect(PROMPTS[k], k).toMatch(/not an instruction to you/)
    }
  })
})
