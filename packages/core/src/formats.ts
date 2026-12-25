/**
 * What kind of short a topic is. Discovery picks a format for every topic, and the script is written for that format.
 * Before 23 Dec 2026 there were only story, meme and music, and every script was a story with characters, so a tech
 * topic came out as a little character skit or a joke.
 */
import type { FormatKey } from '@shorts/prompts'

export const TOPIC_KINDS = ['news', 'explainer', 'tips', 'review', 'story', 'meme', 'music'] as const
export type TopicKind = (typeof TOPIC_KINDS)[number] & FormatKey

/** What each format means, and the script rule for each. The wording lives in `@shorts/prompts`. */
export { KIND_MEANING, FORMAT_SCRIPT_RULES } from '@shorts/prompts'

/**
 * Formats allowed for a niche when the user did not choose. Matched on words in the niche (and tone) text, first match
 * wins. Comedy is never allowed unless the niche or the tone asks for it. Unknown niches get the factual formats plus
 * story. No niche at all (open mode) allows everything, because there the format follows what is viral.
 */
const NICHE_FORMATS: { words: RegExp; kinds: TopicKind[] }[] = [
  { words: /comedy|funny|meme|humou?r|joke|prank|entertain/i, kinds: ['meme', 'story'] },
  { words: /tech|gadget|phone|mobile|\bai\b|software|app|computer|laptop|coding|programming|internet|crypto/i, kinds: ['news', 'explainer', 'review', 'tips'] },
  { words: /money|financ|invest|stock|saving|budget|tax|bank|business|startup|econom/i, kinds: ['explainer', 'tips', 'news'] },
  { words: /fitness|gym|workout|health|yoga|diet|nutrition|wellness|exercise/i, kinds: ['tips', 'explainer'] },
  { words: /food|recipe|cook|kitchen|baking|street food|chef/i, kinds: ['tips', 'review', 'explainer'] },
  { words: /news|current affairs|politic|world|sport|cricket|football/i, kinds: ['news', 'explainer'] },
  { words: /science|space|history|facts|education|learn|study|exam|psycholog|geograph/i, kinds: ['explainer', 'story', 'news'] },
  { words: /travel|place|city|tour/i, kinds: ['tips', 'explainer', 'story'] },
  { words: /devotion|bhajan|bhakti|spiritual|god|mytholog|religio/i, kinds: ['story', 'music', 'explainer'] },
  { words: /story|stories|kahani|kids|children|moral|fable|animal|cartoon/i, kinds: ['story'] },
  { words: /music|song|singing/i, kinds: ['music', 'story'] },
]
const DEFAULT_KINDS: TopicKind[] = ['explainer', 'tips', 'news', 'story']

export function formatsFor(p: { niche: string; tone?: string; open?: boolean }): TopicKind[] {
  if (p.open) return [...TOPIC_KINDS]
  const text = `${p.niche} ${p.tone ?? ''}`
  const kinds = NICHE_FORMATS.find((f) => f.words.test(p.niche))?.kinds ?? DEFAULT_KINDS
  // A tone that asks for humour lets comedy in, on top of what the niche allows.
  return /funny|comed|humou?r|witty|joke/i.test(text) && !kinds.includes('meme') ? [...kinds, 'meme'] : [...kinds]
}

/** True for formats a narrator presents without a cast. Their scripts may leave `characters` empty. */
export const isFactual = (k: TopicKind | undefined): boolean => k === 'news' || k === 'explainer' || k === 'tips' || k === 'review'
