import { describe, expect, it } from 'vitest'
import { AIMessage, type BaseMessage } from '@langchain/core/messages'
import type { Article } from '@shorts/core'
import { explore, IDEA_NOTICE, IDEA_NOTICE_OFF, type ExploreInput } from './explore'
import { factsFor } from './providers'
import { answerOf, checkResearch, langGraphResearcher, numbersIn, type ChatFactory } from './research'
import { googleNews, parseNews } from './news'
import { dateFromText, langSearch, siteOf } from './web'
import type { Brain, ExploreProfile, GroupedTopic, NewsSource, ResearchOutput, Researcher, Video, VideoSource } from './types'

const profile: ExploreProfile = {
  niche: 'Money (saving, investing, personal finance)', audience: 'everyone', tone: 'friendly', language: 'hi', keywords: [], bannedTopics: [],
  idea: 'RBI rate decision and home loan EMIs',
}
const video = (id: string, channel: string): Video => ({ id, title: `title ${id}`, channelId: channel, channel, views: 20000, subs: 5000, ageDays: 3, seconds: 40 })
const today = new Date().toISOString().slice(0, 10)
const src = (id: string, over: Partial<Article> = {}): Article => ({ id, title: `Source ${id}`, site: 'example.com', url: `https://example.com/${id}`, date: today, snippet: '', from: 'web', ...over })

const trendTopic = (over: Partial<GroupedTopic> = {}): GroupedTopic => ({ title: 'Trend topic', angle: 'a', hook: 'h', fit: 'high', fitReason: 'fits', kind: 'explainer', timely: null, videoIds: ['v1', 'v2'], ...over })
function brain(over: Partial<Brain> = {}): Brain & { seen: { headlines?: unknown } } {
  const seen: { headlines?: unknown } = {}
  return {
    seen,
    terms: async () => ['RBI MPC latest announcement this week 2026 home loan EMI update Shorts', 'Rent vs Buy India financial comparison Shorts'],
    names: async () => [],
    group: async (input) => { seen.headlines = input.headlines; return [trendTopic()] },
    pattern: async () => '',
    ...over,
  }
}
function source(hits: (term: string, days?: number) => Video[]): VideoSource & { calls: [string, number | undefined][] } {
  const calls: [string, number | undefined][] = []
  return { calls, search: async (term, days) => { calls.push([term, days]); return hits(term, days) } }
}
/** What a research agent found: one good topic and one citing a source that does not exist. */
const research = (out: Partial<ResearchOutput> = {}): Researcher & { calls: { reason: string }[] } => {
  const calls: { reason: string }[] = []
  return {
    calls,
    async research({ reason, log }) {
      calls.push({ reason })
      log('tool::Google News “RBI repo rate”::2 headlines, newest ' + today)
      return {
        sources: [src('S1', { title: 'RBI hikes repo rate by 50 bps to 6%', site: 'CNBC-TV18', from: 'news' }), src('S2', { snippet: 'EMI on a Rs 50 lakh loan rises by Rs 1,569 a month.' })],
        queries: ['Google News: RBI repo rate'],
        latest: { what: 'RBI raised the repo rate to 6%', date: today, sourceId: 'S1' },
        topics: [
          { title: 'RBI raised the repo rate: your EMI', angle: 'A higher repo rate raises a floating EMI', hook: 'Repo rate is now 6%', kind: 'news', fit: 'high', fitReason: 'fresh',
            facts: [{ text: 'RBI ने repo rate 50 bps बढ़ाकर 6% किया।', sourceIds: ['S1'] }, { text: '₹50 लाख के loan पर EMI ₹1,569 बढ़ सकती है।', sourceIds: ['S2'] }] },
          { title: 'Invented topic', angle: 'a', hook: 'h', kind: 'tips', fit: 'high', fitReason: '', facts: [{ text: 'Something', sourceIds: ['S99'] }] },
        ],
        ...out,
      }
    },
  }
}
const input = (over: Partial<ExploreInput>): ExploreInput => ({
  profile, brain: brain(), source: source(() => []), trends: async () => [], ownChannelId: '', done: [], ...over,
})

describe('nothing found for the terms', () => {
  it('searches again with each term\'s first words before giving up', async () => {
    const yt = source((term) => (term.split(' ').length <= 3 ? [video('v1', 'c1'), video('v2', 'c2')] : []))
    const log: string[] = []
    const out = await explore(input({ source: yt, log: (m) => log.push(m), brain: brain({ group: async () => [trendTopic({ aboutIdea: true })] }) }))
    expect(log).toContain('widen')
    expect(yt.calls.some(([t]) => t === 'RBI MPC latest')).toBe(true)
    expect(out.topics[0]!.title).toBe('Trend topic')
    expect(out.report.notes.join(' ')).toMatch(/shorter terms/)
  })
  it('then the niche name alone, then a month back', async () => {
    const yt = source(() => [])
    await explore(input({ source: yt, researcher: research() }))
    expect(yt.calls.map(([t]) => t)).toContain('Money')
    expect(yt.calls.some(([, days]) => days === 30)).toBe(true)
  })
  it('with no idea, stops with a plain message', async () => {
    await expect(explore(input({ profile: { ...profile, idea: '' }, researcher: research() }))).rejects.toThrow(/YouTube had no recent Shorts.*Add an idea/)
  })
  it('with an idea but no research agent, says what it needs', async () => {
    await expect(explore(input({}))).rejects.toThrow(/POLLINATIONS_API_KEY/)
  })
})

describe('researching the idea', () => {
  it('nothing on YouTube: the topics come from the research, checked, with a notice and the latest event', async () => {
    const r = research()
    const log: string[] = []
    const out = await explore(input({ researcher: r, log: (m) => log.push(m) }))
    expect(r.calls).toEqual([{ reason: 'none' }])
    expect(log).toEqual(expect.arrayContaining(['widen', 'research::No trending Shorts were found for your idea', 'verify::2 facts kept, 1 dropped, 1 topic']))
    expect(out.topics.map((t) => t.title)).toEqual(['RBI raised the repo rate: your EMI'])
    expect(out.topics[0]).toMatchObject({ basis: 'idea', kind: 'news', evidence: [], facts: [{ sources: ['S1'] }, { sources: ['S2'] }] })
    expect(out.report.ideaResearch).toMatchObject({ reason: 'none', notice: IDEA_NOTICE, articles: 2, latest: { what: 'RBI raised the repo rate to 6%', date: today, source: 'CNBC-TV18' }, checked: { kept: 2, dropped: 1 } })
  })
  it('trending topics found but none about the idea: researches it and puts its topics first', async () => {
    const yt = source(() => [video('v1', 'c1'), video('v2', 'c2')])
    const r = research()
    const out = await explore(input({ source: yt, researcher: r, brain: brain({ group: async () => [trendTopic({ aboutIdea: false })] }) }))
    expect(r.calls).toEqual([{ reason: 'offIdea' }])
    expect(out.topics.map((t) => [t.title, t.basis ?? 'trend'])).toEqual([['RBI raised the repo rate: your EMI', 'idea'], ['Trend topic', 'trend']])
    expect(out.report.ideaResearch!.notice).toBe(IDEA_NOTICE_OFF)
    expect(out.report.videoCount).toBe(2)
  })
  it('puts trending topics about the idea first, whatever their rank', async () => {
    const yt = source(() => [video('v1', 'c1'), video('v2', 'c2'), video('v3', 'c3')])
    const out = await explore(input({ source: yt, researcher: research(), brain: brain({ group: async () => [trendTopic({ title: 'Popular, off idea', videoIds: ['v1', 'v2', 'v3'] }), trendTopic({ title: 'About the idea', videoIds: ['v1'], aboutIdea: true })] }) }))
    expect(out.topics.map((t) => t.title)).toEqual(['About the idea', 'Popular, off idea'])
  })
  it('does not research when a trending topic is about the idea', async () => {
    const r = research()
    const out = await explore(input({ source: source(() => [video('v1', 'c1'), video('v2', 'c2')]), researcher: r, brain: brain({ group: async () => [trendTopic({ aboutIdea: true })] }) }))
    expect(r.calls).toEqual([])
    expect(out.topics[0]!.aboutIdea).toBe(true)
  })
  it('keeps the trending topics, with a note, when researching an off-idea run finds nothing usable', async () => {
    const out = await explore(input({ source: source(() => [video('v1', 'c1'), video('v2', 'c2')]), researcher: research({ topics: [] }) }))
    expect(out.topics.map((t) => t.title)).toEqual(['Trend topic'])
    expect(out.report.notes.join(' ')).toMatch(/Your idea was researched, but nothing usable was found/)
  })
  it('stops when nothing on YouTube and nothing survives the check', async () => {
    await expect(explore(input({ researcher: research({ topics: [] }) }))).rejects.toThrow(/no topic whose facts match its sources/)
  })
})

describe('Google News in the topic step', () => {
  it('gives the topic step dated headlines and keeps the ones a topic cites', async () => {
    const news: NewsSource = { search: async (q) => [{ title: `Headline about ${q}`, site: 'Livemint', url: `https://n/${q}`, date: today, snippet: '', from: 'news' }] }
    const b = brain({ group: async (i) => { b.seen.headlines = i.headlines; return [trendTopic({ newsIds: ['N1', 'N99'], aboutIdea: true })] } })
    const log: string[] = []
    const out = await explore(input({ source: source(() => [video('v1', 'c1'), video('v2', 'c2')]), brain: b, news, log: (m) => log.push(m) }))
    const sent = b.seen.headlines as { id: string; title: string }[]
    expect(sent[0]!.id).toBe('N1')
    expect(sent.some((h) => h.title.includes('RBI rate decision'))).toBe(true)
    expect(out.topics[0]!.headlines!.map((h) => h.id)).toEqual(['N1'])
    expect(out.report.headlines).toBe(sent.length)
    expect(log.some((m) => m.startsWith('news::'))).toBe(true)
  })
  it('goes on with a note when Google News fails', async () => {
    const news: NewsSource = { search: async () => { throw new Error('Google News 503') } }
    const out = await explore(input({ source: source(() => [video('v1', 'c1'), video('v2', 'c2')]), brain: brain({ group: async () => [trendTopic({ aboutIdea: true })] }), news }))
    expect(out.report.notes.join(' ')).toMatch(/Google News for ".*" failed: Google News 503/)
  })
})

describe('checkResearch', () => {
  const now = Date.parse('2026-12-23')
  const out = (topics: ResearchOutput['topics'], sources: Article[]): ResearchOutput => ({ topics, sources, queries: [], latest: null })
  const t = (over: Partial<ResearchOutput['topics'][number]>) => ({ title: 'T', angle: 'a', hook: 'h', kind: 'explainer' as const, fit: 'high' as const, fitReason: '', facts: [], ...over })
  it('drops a fact whose number is not in its source (the model mixed up two sources)', () => {
    const r = checkResearch(out([t({ facts: [{ text: 'EMI falls by ₹781 on a ₹50 lakh loan', sourceIds: ['S1'] }, { text: 'The repo rate is 6%', sourceIds: ['S2'] }] })], [
      src('S1', { snippet: 'A home loan of Rs 75 lakh costs an EMI of Rs 63,905.' }), src('S2', { title: 'RBI hikes repo rate to 6%', date: '2026-12-21' }),
    ]), { banned: [], done: [], now })
    expect(r.topics[0]!.facts).toEqual([{ text: 'The repo rate is 6%', sources: ['S2'] }])
    expect([r.kept, r.dropped]).toEqual([1, 1])
  })
  it('reads Indian thousands, Hindi digits and the source date', () => {
    const s = [src('S1', { snippet: 'benefit of Rs 1,87,440 over 20 years', date: '2026-12-04' })]
    const r = checkResearch(out([t({ facts: [{ text: '20 साल में ₹१,८७,४४० का फायदा, 4 दिसंबर को', sourceIds: ['S1'] }] })], s), { banned: [], done: [], now })
    expect(r.kept).toBe(1)
    expect(numbersIn('₹1,569 और 8.25%')).toEqual(['1569', '8.25'])
  })
  it('drops a topic whose hook has a number none of its facts back', () => {
    const r = checkResearch(out([t({ hook: 'EMI up by ₹2,000', facts: [{ text: 'Repo rate is 6%', sourceIds: ['S1'] }] })], [src('S1', { title: 'Repo rate 6%' })]), { banned: [], done: [], now })
    expect(r.topics).toEqual([])
  })
  it('turns news with no recent dated source into an explainer, and an undated source never counts as recent', () => {
    const r = checkResearch(out([
      t({ title: 'fresh', kind: 'news', facts: [{ text: 'Rate hiked', sourceIds: ['S1'] }] }),
      t({ title: 'undated', kind: 'news', facts: [{ text: 'Rate cut', sourceIds: ['S2'] }] }),
      t({ title: 'old', kind: 'news', facts: [{ text: 'Rate cut', sourceIds: ['S3'] }] }),
    ], [src('S1', { date: '2026-12-20' }), src('S2', { date: null }), src('S3', { date: '2026-10-01' })]), { banned: [], done: [], now })
    expect(r.topics.map((x) => [x.title, x.kind])).toEqual([['fresh', 'news'], ['old', 'explainer'], ['undated', 'explainer']])
  })
  it('keeps "latest" only when it cites a dated source', () => {
    const s = [src('S1', { site: 'CNBC-TV18', date: '2026-12-04' }), src('S2', { date: null })]
    const f = [t({ facts: [{ text: 'x', sourceIds: ['S1'] }] })]
    expect(checkResearch({ ...out(f, s), latest: { what: 'Hike', date: 'whatever', sourceId: 'S1' } }, { banned: [], done: [], now }).latest).toEqual({ what: 'Hike', date: '2026-12-04', source: 'CNBC-TV18' })
    expect(checkResearch({ ...out(f, s), latest: { what: 'Cut', date: '2026-12-22', sourceId: 'S2' } }, { banned: [], done: [], now }).latest).toBeNull()
  })
  it('drops banned and already-made topics', () => {
    const f = [{ text: 'x', sourceIds: ['S1'] }]
    const r = checkResearch(out([t({ title: 'Done one', facts: f }), t({ title: 'A war story', facts: f }), t({ title: 'ok', facts: f })], [src('S1')]), { banned: ['war'], done: ['done one'], now })
    expect(r.topics.map((x) => x.title)).toEqual(['ok'])
  })
})

/** A chat model that replies from a script, and records what it was sent and whether it could call tools. */
function scripted(replies: AIMessage[]): ChatFactory & { sent: { choice: string; messages: BaseMessage[] }[] } {
  const sent: { choice: string; messages: BaseMessage[] }[] = []
  const f = ((_tools, choice) => ({ invoke: async (messages: BaseMessage[]) => { sent.push({ choice, messages }); return replies.shift()! } })) as ChatFactory & { sent: typeof sent }
  f.sent = sent
  return f
}
const call = (name: string, args: object, id: string) => new AIMessage({ content: '', tool_calls: [{ name, args: args as Record<string, unknown>, id, type: 'tool_call' }] })
const finalAnswer = JSON.stringify({ latest: { what: 'Hike to 6%', date: '2026-12-04', sourceId: 'S1' }, topics: [{ title: 'T', angle: 'a', hook: 'h', kind: 'news', fit: 'high', fitReason: '', facts: [{ text: 'Repo rate 6%', sourceIds: ['S1'] }] }] })

describe('the research agent (LangGraph)', () => {
  const news: NewsSource = { search: async (q) => [{ title: `RBI hikes repo rate to 6% (${q})`, site: 'CNBC-TV18', url: 'https://n/1', date: '2026-12-04', snippet: '', from: 'news' }] }
  const web = { search: async () => [{ title: 'EMI calculator', site: 'mint.com', url: 'https://w/1', date: null, snippet: 'EMI text', from: 'web' as const }, { title: 'dup', site: 'x', url: 'https://n/1', date: null, snippet: '', from: 'web' as const }] }
  it('searches with the tools, numbers every source once, logs each search, and returns the model\'s answer', async () => {
    const chat = scripted([call('google_news', { query: 'RBI repo rate', days: 14 }, 'c1'), call('web_search', { query: 'home loan EMI' }, 'c2'), new AIMessage(`Here it is:\n\`\`\`json\n${finalAnswer}\n\`\`\``)])
    const log: string[] = []
    const out = await langGraphResearcher({ chat, news, web, today: () => '2026-12-23' }).research({ profile, done: ['Old title'], reason: 'none', log: (m) => log.push(m) })
    expect(out.sources.map((s) => [s.id, s.from])).toEqual([['S1', 'news'], ['S2', 'web']])
    expect(out.queries).toEqual(['Google News: RBI repo rate', 'Web: home loan EMI'])
    expect(log).toEqual(['tool::Google News “RBI repo rate”::1 headline, newest 2026-12-04', 'tool::Web “home loan EMI”::2 articles, 1 dated'])
    expect(out.latest).toEqual({ what: 'Hike to 6%', date: '2026-12-04', sourceId: 'S1' })
    expect(out.topics[0]!.facts[0]!.sourceIds).toEqual(['S1'])
    // The system prompt carries today's date, the reason and the profile as data.
    const first = chat.sent[0]!.messages[0]!.content as string
    expect(first).toMatch(/Today is 2026-12-23/)
    expect(first).toMatch(/no recent YouTube Shorts were found/)
    expect(first).toMatch(/"alreadyMade":\["Old title"\]/)
    // The tool result the model saw has the id to cite.
    expect(JSON.stringify(chat.sent[1]!.messages.at(-1)!.content)).toMatch(/S1/)
  })
  it('after its rounds are used, asks for the answer without tools', async () => {
    const chat = scripted([call('google_news', { query: 'a' }, 'c1'), call('google_news', { query: 'b' }, 'c2'), new AIMessage(finalAnswer)])
    const out = await langGraphResearcher({ chat, news, rounds: 1 }).research({ profile, done: [], reason: 'offIdea', log: () => {} })
    expect(chat.sent.map((s) => s.choice)).toEqual(['auto', 'auto', 'none'])
    const last = chat.sent[2]!.messages
    expect(String(last.at(-1)!.content)).toMatch(/Stop searching now/)
    // The unanswered request for more searches is not sent back.
    expect(last.some((m) => (m as AIMessage).tool_calls?.some((c) => c.id === 'c2'))).toBe(false)
    expect(out.topics).toHaveLength(1)
  })
  it('a failed search is reported to the model, not thrown', async () => {
    const broken: NewsSource = { search: async () => { throw new Error('Google News 503') } }
    const chat = scripted([call('google_news', { query: 'a' }, 'c1'), new AIMessage(finalAnswer)])
    const log: string[] = []
    await langGraphResearcher({ chat, news: broken }).research({ profile, done: [], reason: 'none', log: (m) => log.push(m) })
    expect(log).toEqual(['tool::Google News “a”::failed'])
    expect(JSON.stringify(chat.sent[1]!.messages.at(-1)!.content)).toMatch(/Search failed: Google News 503/)
  })
  it('an answer with no JSON is an error', () => {
    expect(() => answerOf('Sorry, I could not find anything.')).toThrow(/gave no topics/)
  })
})

describe('script facts for an idea topic', () => {
  it('gives the script its checked facts with their sources, and nothing for a trend topic', () => {
    const topics = [
      { title: 'From idea', angle: 'a', hook: 'h', kind: 'explainer' as const, confidence: 'Low' as const, channels: 0, fit: 'high' as const, fitReason: '', timely: null, evidence: [], basis: 'idea' as const,
        articles: [src('S1', { site: 'mint.com', date: '2026-12-21' })], facts: [{ text: 'Repo rate is 6%', sources: ['S1'] }] },
      { title: 'From trend', angle: 'a', hook: 'h', kind: 'explainer' as const, confidence: 'High' as const, channels: 3, fit: 'high' as const, fitReason: '', timely: null, evidence: [] },
    ]
    const facts = factsFor({ topics }, 'From idea. Angle: a. Hook idea: h')
    expect(facts).toMatch(/- Repo rate is 6% \(mint\.com, 2026-12-21\)/)
    expect(facts).toMatch(/Never invent/)
    expect(factsFor({ topics }, 'From trend. Angle: a. Hook idea: h')).toBeNull()
  })
})

describe('Google News client', () => {
  const xml = `<rss><channel><item><title>RBI hikes repo rate to 6% - Livemint</title><link>https://news.google.com/rss/articles/abc</link><pubDate>Mon, 21 Dec 2026 06:30:00 GMT</pubDate><source url="https://www.livemint.com">Livemint</source></item>
    <item><title><![CDATA[Home loan EMI &amp; you - The Economic Times]]></title><link>https://news.google.com/rss/articles/def</link><pubDate>Thu, 10 Dec 2026 05:00:00 GMT</pubDate><source url="https://economictimes.com">The Economic Times</source></item></channel></rss>`
  it('reads title, source, link and date, newest first', () => {
    expect(parseNews(xml)).toEqual([
      { title: 'RBI hikes repo rate to 6%', site: 'Livemint', url: 'https://news.google.com/rss/articles/abc', date: '2026-12-21', snippet: '', from: 'news' },
      { title: 'Home loan EMI & you', site: 'The Economic Times', url: 'https://news.google.com/rss/articles/def', date: '2026-12-10', snippet: '', from: 'news' },
    ])
  })
  it('asks for the India edition in the run language, over the given days', async () => {
    let url = ''
    const fetch = (async (u: string) => { url = u; return new Response(xml) }) as unknown as typeof globalThis.fetch
    await googleNews({ language: 'hi', fetch }).search('RBI रेपो रेट', 14)
    expect(url).toBe(`https://news.google.com/rss/search?q=${encodeURIComponent('RBI रेपो रेट when:14d')}&hl=hi&gl=IN&ceid=IN:hi`)
  })
})

describe('LangSearch client', () => {
  it('sends the query with a Bearer key, keeps 1,500 characters of text, and reads a date from the text', async () => {
    let sent: { url: string; init: RequestInit } | undefined
    const text = `Posted: December 04, 2026 ${'x'.repeat(2000)}`
    const fetch = (async (url: string, init: RequestInit) => {
      sent = { url, init }
      return new Response(JSON.stringify({ code: 200, data: { webPages: { value: [
        { name: ' RBI keeps repo rate ', url: 'https://www.mint.com/a', snippet: 'The  MPC\nheld', datePublished: '2026-12-21T08:00:00Z' },
        { name: 'Old story', url: 'https://x.com/b', snippet: text, datePublished: null },
        { name: null, url: 'https://x.com' },
      ] } } }), { status: 200 })
    }) as unknown as typeof globalThis.fetch
    const out = await langSearch({ apiKey: 'k', fetch }).search('RBI rate', 'oneWeek')
    expect((sent!.init.headers as Record<string, string>).Authorization).toBe('Bearer k')
    expect(JSON.parse(String(sent!.init.body))).toEqual({ query: 'RBI rate', freshness: 'oneWeek', count: 10 })
    expect(out[0]).toEqual({ title: 'RBI keeps repo rate', url: 'https://www.mint.com/a', site: 'mint.com', date: '2026-12-21', snippet: 'The MPC held', from: 'web' })
    expect(out[1]!.date).toBe('2026-12-04')
    expect(out[1]!.snippet).toHaveLength(1500)
    expect(out).toHaveLength(2)
  })
  it('throws with LangSearch\'s own message on an error status', async () => {
    const fetch = (async () => new Response(JSON.stringify({ code: '401', message: 'Invalid API key' }), { status: 401 })) as unknown as typeof globalThis.fetch
    await expect(langSearch({ apiKey: 'bad', fetch }).search('q', 'oneWeek')).rejects.toThrow('LangSearch 401: Invalid API key')
  })
  it('reads publish dates written in the text, and nothing else', () => {
    expect(dateFromText('RBI hike ... First Published: Dec 07 2026 | 11:04 AM IST')).toBe('2026-12-07')
    expect(dateFromText('Updated: 7 December 2026')).toBe('2026-12-07')
    expect(dateFromText('The policy meeting on December 4, 2026 raised rates')).toBeNull()
    expect(siteOf({ url: 'https://www.business-standard.com/x' })).toBe('business-standard.com')
  })
})
