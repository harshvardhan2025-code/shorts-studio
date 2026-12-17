import { describe, expect, it, vi } from 'vitest'
import { confidenceOf, rankTopics } from './rank'
import { parseTrends } from './trends'
import { extractJsonText, makeGemini } from './gemini'
import { explore } from './explore'
import { tidyHashtags, withExplore } from './providers'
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
  it('carries on without trends or a story pattern, and says so', async () => {
    const out = await explore({
      profile, source: source(), ownChannelId: 'me', done: [],
      brain: { ...brain, pattern: async () => { throw new Error('quota') } },
      trends: async () => { throw new Error('down') },
    })
    expect(out.topics).toHaveLength(1)
    expect(out.report.notes.join(' ')).toMatch(/Trends.*story pattern/is)
  })
  it('fails plainly when nothing is found instead of inventing topics', async () => {
    const empty: VideoSource = { search: async () => [] }
    await expect(explore({ profile, brain, source: empty, trends: async () => [], ownChannelId: 'me', done: [] })).rejects.toThrow(/No recent videos/)
  })
})
