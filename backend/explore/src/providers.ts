import { sumUsd, usageItem, type ResearchReport, type UsageStep } from '@shorts/core'
import type { LLM, Providers } from '@shorts/providers'
import { FORMAT_SCRIPT_RULES, CLARITY_CHECK, CLARITY_RULES, SCRIPT_RULES, clarityPrompt, ideaFacts, matchPrompt, policyPrompt, scriptRequest, summaryPrompt } from '@shorts/prompts'
import { explore } from './explore'
import { geminiBrain } from './brain'
import type { Gemini } from './gemini'
import type { ExploreProfile, NewsSource, Researcher, Trend, VideoSource } from './types'

/** Models sometimes pack several hashtags into one string. Split, add #, drop repeats, keep 8. */
export function tidyHashtags(tags: string[]): string[] {
  const words = tags.flatMap((t) => t.split(/[^\p{L}\p{M}\p{N}_]+/u)).filter(Boolean)
  return [...new Set(words.map((w) => `#${w}`))].slice(0, 8)
}

export interface ExploreDeps {
  profile: ExploreProfile
  gemini: Gemini
  source: VideoSource
  trends: () => Promise<Trend[]>
  ownChannelId: string
  done: string[]
  log?: (m: string) => void
  /** Google News headlines for the topic step. */
  news?: NewsSource
  /** Researches the user's idea when nothing trending matched it. */
  researcher?: Researcher
}

/** The facts block for a topic researched from the user's idea: its checked facts and their sources. Null for a topic from trending Shorts. */
export function factsFor(report: Pick<ResearchReport, 'topics'> | undefined, prompt: string): string | null {
  const t = report?.topics.find((x) => x.basis === 'idea' && x.articles?.length && prompt.includes(`${x.title}. Angle:`))
  if (!t) return null
  const byId = new Map(t.articles!.map((a) => [a.id, a]))
  // Runs saved before facts were checked have only articles: each article's text stands in as its fact.
  const facts = t.facts?.length
    ? t.facts.map((f) => ({ text: f.text, sources: f.sources.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])) }))
    : t.articles!.map((a) => ({ text: `${a.title}: ${a.snippet}`, sources: [a] }))
  return ideaFacts(facts)
}

export { CLARITY_RULES, SCRIPT_RULES, CLARITY_CHECK }

const str = { type: 'string' }
const arr = (items: object) => ({ type: 'array', items })
const obj = (properties: Record<string, object>, required = Object.keys(properties)) => ({ type: 'object', properties, required })
const SCRIPT_SCHEMA = obj({
  hook: str, cta: str, style: str, delivery: { type: 'string', enum: ['narrated', 'dialogue', 'mixed'] }, title: str, description: str, caption: str, hashtags: arr(str), language: { type: 'string', enum: ['en', 'hi'] },
  characters: arr(obj({
    name: str, look: str,
    voice: obj({ gender: { type: 'string', enum: ['male', 'female'] }, age: { type: 'string', enum: ['child', 'young', 'adult', 'elder'] }, tone: str }, ['gender', 'age']),
  }, ['name', 'look'])),
  beats: arr(obj({
    text: str, onScreen: str, visual: obj({ kind: { type: 'string', enum: ['ai', 'stock'] }, query: str, prompt: str }),
    speaker: str,
    ownVoice: { type: 'boolean' },
    characters: arr(str),
    shot: obj({
      framing: { type: 'string', enum: ['wide', 'medium', 'close'] },
      camera: { type: 'string', enum: ['push_in', 'pull_out', 'pan_left', 'pan_right'] },
      focus: obj({ x: { type: 'number' }, y: { type: 'number' } }),
    }),
    impact: { type: 'boolean' },
  }, ['text', 'visual'])),
}, ['hook', 'cta', 'title', 'description', 'caption', 'hashtags', 'language', 'beats'])
const CLARITY_SCHEMA = obj({ clear: { type: 'boolean' }, problems: arr(str) }, ['clear'])
const SUMMARY_SCHEMA = obj({ summary: str, hookAnswered: { type: 'boolean' } })
const MATCH_SCHEMA = obj({ match: { type: 'boolean' }, gap: str }, ['match'])
const POLICY_SCHEMA = obj({ ok: { type: 'boolean' }, reason: str }, ['ok'])

/**
 * Plugs Explore into the existing generation pipeline: real topics and scripts from YouTube + Gemini.
 * Voice, visuals and rendering stay whatever `base` provides.
 */
/**
 * The structure learned in discovery, for a script whose brief is `prompt`, or null. It was learned from one format's
 * videos (the top topic's), so only a script in that format gets it: a news or tips script must not follow a story's
 * beats. The brief carries its format's rule word for word, which is how the format is read. Older runs have no
 * `patternKind`; theirs was always studied from a story.
 */
export function patternFor(report: Pick<ResearchReport, 'pattern' | 'patternKind'> | undefined, prompt: string): string | null {
  if (!report?.pattern) return null
  return prompt.includes(FORMAT_SCRIPT_RULES[report.patternKind ?? 'story']) ? report.pattern : null
}

export function withExplore(base: Providers, d: ExploreDeps): Providers {
  let report: ResearchReport | undefined
  /** Gemini calls made since the last charge, as usage for `step` (input and output tokens priced separately). */
  const charge = (step: UsageStep) => {
    const usage = (d.gemini.drainUsage?.() ?? []).flatMap((u) => [
      usageItem(step, u.provider ?? 'gemini', u.model, 'input_tokens', u.inputTokens),
      usageItem(step, u.provider ?? 'gemini', u.model, 'output_tokens', u.outputTokens),
    ])
    return { usage, usd: sumUsd(usage) }
  }
  const llm: LLM = {
    async json({ task, system, prompt, schema }) {
      if (task === 'enrich') return { data: schema.parse({ keywords: d.profile.keywords, competitors: [], pillars: [] }), usd: 0 }
      if (task === 'script') {
        const raw = (await d.gemini.json(scriptRequest({ system, pattern: patternFor(report, prompt), topic: prompt, facts: factsFor(report, prompt) }), SCRIPT_SCHEMA)) as { hashtags?: unknown }
        const hashtags = Array.isArray(raw.hashtags) ? tidyHashtags(raw.hashtags.map(String)) : raw.hashtags
        const paid = charge('script')
        return { data: schema.parse({ ...raw, hashtags }), ...paid }
      }
      if (task === 'policy') {
        const banned = d.profile.bannedTopics.join(', ')
        const raw = await d.gemini.json(policyPrompt({ system, banned, script: prompt }), POLICY_SCHEMA)
        return { data: schema.parse(raw), ...charge('policy') }
      }
      if (task === 'clarity') {
        const raw = await d.gemini.json(clarityPrompt({ system, script: prompt }), CLARITY_SCHEMA)
        return { data: schema.parse(raw), ...charge('script') }
      }
      if (task === 'summary') {
        const raw = await d.gemini.json(summaryPrompt({ system, script: prompt }), SUMMARY_SCHEMA)
        return { data: schema.parse(raw), ...charge('script') }
      }
      if (task === 'match') {
        const raw = await d.gemini.json(matchPrompt(JSON.parse(prompt) as { intended: string; summary: string }), MATCH_SCHEMA)
        return { data: schema.parse(raw), ...charge('script') }
      }
      return base.llm.json({ task, system, prompt, schema, model: 'fast' })
    },
  }
  return {
    ...base,
    llm,
    // Placeholder media costs nothing, so it must not eat the per-short budget.
    tts: { speak: async (...a) => ({ ...(await base.tts.speak(...a)), usd: 0 }) },
    videoGen: { generate: async (...a) => ({ ...(await base.videoGen.generate(...a)), usd: 0 }) },
    research: {
      async discover(_keywords, _niche, count = 10) {
        const out = await explore({ profile: d.profile, brain: geminiBrain(d.gemini), source: d.source, trends: d.trends, ownChannelId: d.ownChannelId, done: d.done, log: d.log, news: d.news, researcher: d.researcher })
        report = out.report
        // The pipeline sorts by score, so the score only has to keep Explore's order.
        const topics = out.topics.slice(0, count).map((t, i) => ({
          title: t.title, angle: t.angle, hook: t.hook, kind: t.kind, sources: (t.articles ?? []).map((a) => a.url), score: +(1 - i / 1000).toFixed(3),
          momentum: 0, fit: 0, saturation: 0, freshness: 0,
        }))
        return { topics, report, ...charge('discover') }
      },
    },
  }
}
