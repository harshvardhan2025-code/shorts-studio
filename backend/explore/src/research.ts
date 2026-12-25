import { z } from 'zod'
import { ChatOpenAI } from '@langchain/openai'
import { tool, type StructuredToolInterface } from '@langchain/core/tools'
import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages'
import { END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph'
import { ToolNode } from '@langchain/langgraph/prebuilt'
import { KIND_MEANING, TOPIC_KINDS, formatsFor, type Article, type TopicInsight, type TopicKind } from '@shorts/core'
import { DATA_NOTICE, RESEARCH } from '@shorts/prompts'
import type { NewsSource, ResearchOutput, ResearchedTopic, Researcher, WebSource } from './types'

/** Rounds of searching the agent may do (one round can hold several searches), headlines or articles kept per search, sources in all. */
export const RESEARCH_LIMITS = { rounds: 4, perSearch: 8, sources: 40 }
/** News needs a recent source: a "news" topic with no cited source dated within this many days becomes an explainer. */
export const NEWS_MAX_AGE_DAYS = 14

/** The one thing the graph needs from a chat model. */
export interface ChatModel { invoke(messages: BaseMessage[]): Promise<AIMessage> }
/** Makes a chat model that may call `tools` ('auto'), or must answer in text ('none'). */
export type ChatFactory = (tools: StructuredToolInterface[], choice: 'auto' | 'none') => ChatModel

/** The Pollinations text models through their OpenAI-style endpoint, each tried in order when the one before fails. */
export function pollinationsChat(o: { apiKey: string; models: string[] }): ChatFactory {
  return (tools, choice) => ({
    async invoke(messages) {
      let last: unknown
      for (const model of o.models) {
        try {
          const chat = new ChatOpenAI({ model, apiKey: o.apiKey, configuration: { baseURL: 'https://gen.pollinations.ai/v1' }, temperature: 0.2, maxRetries: 1, timeout: 90_000 })
          return (await chat.bindTools(tools, { tool_choice: choice }).invoke(messages)) as AIMessage
        } catch (e) { last = e }
      }
      throw last instanceof Error ? last : new Error(String(last))
    },
  })
}

const kinds = z.enum(TOPIC_KINDS)
const Answer = z.object({
  latest: z.object({ what: z.string(), date: z.string(), sourceId: z.string() }).nullable().catch(null).default(null),
  topics: z.array(z.object({
    title: z.string(), angle: z.string().default(''), hook: z.string().default(''), kind: kinds.catch('explainer'),
    fit: z.enum(['high', 'medium', 'low']).catch('medium'), fitReason: z.string().default(''),
    facts: z.array(z.object({ text: z.string(), sourceIds: z.array(z.string()).default([]) })).default([]),
  })).default([]),
})

/** The JSON object in a model's answer, which may come wrapped in a code fence or a sentence. */
export function answerOf(content: unknown): z.infer<typeof Answer> {
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((c) => (typeof c === 'string' ? c : (c as { text?: string }).text ?? '')).join('') : ''
  const a = text.indexOf('{'), b = text.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error(`The research agent gave no topics: ${text.slice(0, 120) || 'empty answer'}`)
  return Answer.parse(JSON.parse(text.slice(a, b + 1)))
}

/**
 * The research agent: a LangGraph loop of the model and two search tools (Google News for dated headlines, the web for article
 * text). Every source a tool returns gets an id (S1...), which the model must cite. After `RESEARCH_LIMITS.rounds` rounds the
 * model is told to answer with what it has. Each search is logged as a `tool::` step, so the screen shows it as a row.
 */
export function langGraphResearcher(o: { chat: ChatFactory; news: NewsSource; web?: WebSource; today?: () => string; rounds?: number }): Researcher {
  return {
    async research({ profile, done, reason, log }) {
      const sources: Article[] = []
      const byUrl = new Map<string, Article>()
      const queries: string[] = []
      const keep = (found: Omit<Article, 'id'>[]) => found.slice(0, RESEARCH_LIMITS.perSearch).flatMap((a) => {
        if (byUrl.has(a.url)) return [byUrl.get(a.url)!]
        if (sources.length >= RESEARCH_LIMITS.sources) return []
        const s = { ...a, id: `S${sources.length + 1}` }
        sources.push(s); byUrl.set(a.url, s)
        return [s]
      })
      const failed = (what: string, e: unknown) => { log(`tool::${what}::failed`); return `Search failed: ${e instanceof Error ? e.message : String(e)}` }

      const news = tool(async ({ query, days }) => {
        const what = `Google News “${query}”`
        queries.push(`Google News: ${query}`)
        try {
          const got = keep(await o.news.search(query, Math.min(30, Math.max(1, days ?? 14))))
          log(`tool::${what}::${got.length} headline${got.length === 1 ? '' : 's'}${got[0]?.date ? `, newest ${got[0].date}` : ''}`)
          return JSON.stringify(got.map(({ id, title, site, date }) => ({ id, title, site, date })))
        } catch (e) { return failed(what, e) }
      }, { name: 'google_news', description: RESEARCH.tools.news, schema: z.object({ query: z.string().describe('2 to 6 words'), days: z.number().int().min(1).max(30).optional().describe('How far back, 14 by default') }) })

      const web = o.web && tool(async ({ query }) => {
        const what = `Web “${query}”`
        queries.push(`Web: ${query}`)
        try {
          const got = keep(await o.web!.search(query, 'oneMonth'))
          log(`tool::${what}::${got.length} article${got.length === 1 ? '' : 's'}, ${got.filter((a) => a.date).length} dated`)
          return JSON.stringify(got.map(({ id, title, site, date, snippet }) => ({ id, title, site, date, text: snippet })))
        } catch (e) { return failed(what, e) }
      }, { name: 'web_search', description: RESEARCH.tools.web, schema: z.object({ query: z.string().describe('2 to 6 words') }) })

      const tools: StructuredToolInterface[] = web ? [news, web] : [news]
      const agent = o.chat(tools, 'auto'), writer = o.chat(tools, 'none')
      const max = o.rounds ?? RESEARCH_LIMITS.rounds
      let rounds = 0
      const graph = new StateGraph(MessagesAnnotation)
        .addNode('agent', async (s) => ({ messages: [await agent.invoke(s.messages)] }))
        .addNode('tools', new ToolNode(tools))
        // Out of rounds: the last reply asked for more searches, so it is left out (its calls have no results) and the model answers.
        .addNode('answer', async (s) => {
          const ask = new HumanMessage(RESEARCH.final)
          return { messages: [ask, await writer.invoke([...s.messages.slice(0, -1), ask])] }
        })
        .addEdge(START, 'agent')
        .addConditionalEdges('agent', (s) => {
          const last = s.messages.at(-1) as AIMessage
          if (!last.tool_calls?.length) return END
          if (rounds >= max) return 'answer'
          rounds++
          return 'tools'
        }, ['tools', 'answer', END])
        .addEdge('tools', 'agent')
        .addEdge('answer', END)
        .compile()

      const allowed = Object.fromEntries((profile.formats?.length ? profile.formats : formatsFor(profile)).map((k) => [k, KIND_MEANING[k]]))
      const today = o.today?.() ?? new Date().toISOString().slice(0, 10)
      const final = await graph.invoke({ messages: [
        new SystemMessage(`${RESEARCH.system({ today, maxRounds: max, reason })}\n\n${DATA_NOTICE}${JSON.stringify({ profile, allowedFormats: allowed, alreadyMade: done })}`),
        new HumanMessage('Research the idea, then write the topics.'),
      ] }, { recursionLimit: 4 * max + 8 })
      const answer = answerOf(final.messages.at(-1)!.content)
      return { topics: answer.topics as ResearchedTopic[], sources, queries, latest: answer.latest }
    },
  }
}

const DEVANAGARI = '०१२३४५६७८९'
const ascii = (s: string) => s.replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)))
/** Numbers in a text, without thousands commas: "₹1,569" gives "1569", "8.25 per cent" gives "8.25". */
export const numbersIn = (s: string) => (ascii(s).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,(?=\d{2,3}\b)/g, '').replace(/[.,]$/, ''))
/** Everything a fact may be checked against: a source's title, text, site and the parts of its date. */
const searchable = (a: Article) => {
  const [y, m, d] = (a.date ?? '').split('-')
  return ascii(`${a.title} ${a.snippet} ${a.site} ${a.date ?? ''} ${y ?? ''} ${m ?? ''} ${d ?? ''} ${d ? String(+d) : ''} ${m ? String(+m) : ''}`).replace(/(\d),(?=\d)/g, '$1')
}
const hasNumber = (text: string, n: string) => new RegExp(`(?<![\\d.])${n.replace('.', '\\.')}(?![\\d])`).test(text)
const ageDays = (a: Article, now: number) => (a.date && !Number.isNaN(Date.parse(a.date)) ? (now - Date.parse(a.date)) / 864e5 : Infinity)
const norm = (s: string) => s.trim().toLowerCase()
const FIT = { high: 2, medium: 1, low: 0 }

/**
 * Checks what the research agent wrote, in code: the model is told the rules, this makes sure they hold.
 * - A fact is kept only if it cites a source the tools really returned and every number in it appears in one of those sources.
 * - A topic is kept only if it has a kept fact, and every number in its title, angle and hook appears in a kept fact or its sources.
 * - "news" needs a cited source dated in the last `NEWS_MAX_AGE_DAYS` days; otherwise the topic becomes an explainer.
 * - Banned and already-made topics are dropped; the run's formats and fit decide what is shown, newest sources first.
 */
export function checkResearch(out: ResearchOutput, o: { banned: string[]; done: string[]; formats?: TopicKind[]; now?: number }): {
  topics: TopicInsight[]; kept: number; dropped: number; latest: { what: string; date: string; source: string } | null
} {
  const now = o.now ?? Date.now()
  const byId = new Map(out.sources.map((s) => [s.id, s]))
  const banned = o.banned.map(norm).filter(Boolean)
  const done = new Set(o.done.map(norm))
  let kept = 0, dropped = 0
  const topics: TopicInsight[] = []
  for (const t of out.topics) {
    const facts = t.facts.flatMap((f) => {
      const cited = [...new Set(f.sourceIds)].flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
      const ok = cited.length > 0 && numbersIn(f.text).every((n) => cited.some((s) => hasNumber(searchable(s), n)))
      if (ok) kept++; else dropped++
      return ok ? [{ text: f.text.trim(), sources: cited }] : []
    })
    const text = norm(`${t.title} ${t.angle} ${t.hook}`)
    if (!facts.length || banned.some((b) => text.includes(b)) || done.has(norm(t.title))) continue
    const pool = facts.map((f) => `${ascii(f.text)} ${f.sources.map(searchable).join(' ')}`).join(' ')
    if (!numbersIn(`${t.title} ${t.angle} ${t.hook}`).every((n) => hasNumber(pool, n))) { dropped += facts.length; kept -= facts.length; continue }
    const articles = [...new Map(facts.flatMap((f) => f.sources).map((s) => [s.id, s])).values()]
    const recent = articles.some((a) => ageDays(a, now) <= NEWS_MAX_AGE_DAYS)
    topics.push({
      title: t.title, angle: t.angle, hook: t.hook, kind: t.kind === 'news' && !recent ? 'explainer' : t.kind, fit: t.fit, fitReason: t.fitReason,
      timely: null, channels: 0, confidence: 'Low', evidence: [], basis: 'idea', articles,
      facts: facts.map((f) => ({ text: f.text, sources: f.sources.map((s) => s.id) })),
    })
  }
  const inFormat = o.formats?.length ? topics.filter((t) => o.formats!.includes(t.kind)) : topics
  const pool = inFormat.length ? inFormat : topics
  const fitting = pool.filter((t) => t.fit !== 'low')
  const newest = (t: TopicInsight) => Math.min(...(t.articles ?? []).map((a) => ageDays(a, now)))
  const l = out.latest && byId.get(out.latest.sourceId)
  const latest = l && l.date && out.latest ? { what: out.latest.what, date: l.date, source: l.site } : null
  return { topics: (fitting.length ? fitting : pool).sort((a, b) => FIT[b.fit] - FIT[a.fit] || newest(a) - newest(b)), kept, dropped, latest }
}
