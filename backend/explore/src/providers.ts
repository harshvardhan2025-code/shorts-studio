import { sumUsd, usageItem, type ResearchReport, type UsageStep } from '@shorts/core'
import type { LLM, Providers } from '@shorts/providers'
import { explore } from './explore'
import { geminiBrain } from './brain'
import type { Gemini } from './gemini'
import type { ExploreProfile, Trend, VideoSource } from './types'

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
}

export const SCRIPT_RULES = [
  'Write an original story with your own characters. Never reuse another creator\'s characters, lines or plot.',
  'No suffering or violence. Do not present invented events as real.',
  'hook: at most 12 words. 5 to 8 beats. 60 to 110 spoken words in total (hook and beats), about 30 to 40 seconds.',
  'onScreen text at most 40 characters. title at most 90 characters. 3 to 8 hashtags. visual.kind is "ai"; visual.query and visual.prompt are in English.',
  // Picture planning: the picture model cannot remember a character, so every picture must repeat the same words for it.
  'characters: list everyone who appears (at most 4). Each has a name and one fixed look in English: species or kind, colour, size, clothes and one or two marks that set it apart (for example "a small brown mouse with big round ears and a red scarf"). Make characters clearly different from each other in kind and colour, and put at most 3 in one picture.',
  'beat.characters: the names of the characters in that beat\'s picture, exactly as in characters. In visual.prompt describe only the place, the action and the light, never the characters\' looks.',
  'beat.shot: framing is wide, medium or close. camera is push_in (slowly toward the subject), pull_out, pan_left or pan_right. focus is where the subject sits in the picture, x and y from 0 (left, top) to 1 (right, bottom). Vary the framing from beat to beat.',
  'Set beat.impact to true on the one beat with the biggest moment, and on no other.',
].join(' ')

const str = { type: 'string' }
const arr = (items: object) => ({ type: 'array', items })
const obj = (properties: Record<string, object>, required = Object.keys(properties)) => ({ type: 'object', properties, required })
const SCRIPT_SCHEMA = obj({
  hook: str, cta: str, title: str, description: str, caption: str, hashtags: arr(str), language: { type: 'string', enum: ['en', 'hi'] },
  characters: arr(obj({ name: str, look: str })),
  beats: arr(obj({
    text: str, onScreen: str, visual: obj({ kind: { type: 'string', enum: ['ai', 'stock'] }, query: str, prompt: str }),
    characters: arr(str),
    shot: obj({
      framing: { type: 'string', enum: ['wide', 'medium', 'close'] },
      camera: { type: 'string', enum: ['push_in', 'pull_out', 'pan_left', 'pan_right'] },
      focus: obj({ x: { type: 'number' }, y: { type: 'number' } }),
    }),
    impact: { type: 'boolean' },
  }, ['text', 'visual'])),
}, ['hook', 'cta', 'title', 'description', 'caption', 'hashtags', 'language', 'beats'])
const POLICY_SCHEMA = obj({ ok: { type: 'boolean' }, reason: str }, ['ok'])

/**
 * Plugs Explore into the existing generation pipeline: real topics and scripts from YouTube + Gemini.
 * Voice, visuals and rendering stay whatever `base` provides.
 */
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
        const pattern = report?.pattern ? `\n\nFollow this storytelling structure:\n${report.pattern}` : ''
        const raw = (await d.gemini.json(`${system} ${SCRIPT_RULES}${pattern}\n\nTopic: ${prompt}`, SCRIPT_SCHEMA)) as { hashtags?: unknown }
        const hashtags = Array.isArray(raw.hashtags) ? tidyHashtags(raw.hashtags.map(String)) : raw.hashtags
        const paid = charge('script')
        return { data: schema.parse({ ...raw, hashtags }), ...paid }
      }
      if (task === 'policy') {
        const banned = d.profile.bannedTopics.join(', ')
        const raw = await d.gemini.json(`${system}${banned ? ` Also reject: ${banned}.` : ''} Reply with ok, and a short reason if not ok.\n\nScript to review:\n${prompt}`, POLICY_SCHEMA)
        return { data: schema.parse(raw), ...charge('policy') }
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
        const out = await explore({ profile: d.profile, brain: geminiBrain(d.gemini), source: d.source, trends: d.trends, ownChannelId: d.ownChannelId, done: d.done, log: d.log })
        report = out.report
        // The pipeline sorts by score, so the score only has to keep Explore's order.
        const topics = out.topics.slice(0, count).map((t, i) => ({
          title: t.title, angle: t.angle, hook: t.hook, sources: [], score: +(1 - i / 1000).toFixed(3),
          momentum: 0, fit: 0, saturation: 0, freshness: 0,
        }))
        return { topics, report, ...charge('discover') }
      },
    },
  }
}
