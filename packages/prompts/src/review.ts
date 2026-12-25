/** Prompts that read or judge text: channel profile, script clarity, the safety check. Each answers in a small JSON shape. */
import { LANGUAGE_NAME } from './script'

/** A run starts by expanding the profile into keywords. Explore answers this itself without a model, so this is only used with the placeholder providers. */
export const ENRICH_SYSTEM = 'Expand a channel profile into keywords, competitor channels and content pillars.'

/** Fills niche, audience, tone and language from a linked YouTube channel. */
export const FILL_SYSTEM = 'From a YouTube channel, infer a short niche (2-5 words), the target audience, and the tone of voice. Use only what the text supports.'

/** Reads a finished script and says whether it is easy to follow when heard once. Returns `clear`, and up to 3 problems. */
export const CLARITY_CHECK = [
  'You check whether a short video script is easy to understand when heard once, at speed.',
  'It is NOT clear if: a sentence is long or tangled; a word is jargon, formal or bookish for the audience; two or more ideas compete; a beat does not follow from the one before; the reason or example is missing so the point stays abstract; a product, term or name is used without saying what it is; or the ending has no clear payoff.',
  'Be strict but fair: say clear = true when a 12-year-old in the audience would follow every line on first hearing. When not clear, give up to 3 problems, each naming the line (quote a few of its words) and how to fix it.',
].join(' ')

/** The context line before `CLARITY_CHECK`: language, audience and tone the script was written for. */
export const claritySystem = (p: { language: 'en' | 'hi'; tone: string; audience: string }): string =>
  `The script is in ${LANGUAGE_NAME[p.language]}. The audience: ${p.audience}. Tone wanted: ${p.tone}.`

export const clarityPrompt = (a: { system: string; script: string }): string =>
  `${a.system} ${CLARITY_CHECK} Reply with clear, and problems (empty when clear).\n\nScript to read:\n${a.script}`

/**
 * A comprehension test, step 1: a reader who sees only the script, not the topic, says in one sentence what it is about and
 * whether the hook's question or promise was answered. Not told what the short was meant to be, so it cannot guess kindly.
 */
export const SUMMARY_CHECK = [
  'You are a viewer who heard this short video script once and saw nothing else. Do not guess what it was meant to be.',
  'In one plain sentence, say what it is about and what its point or punchline is (summary).',
  'The first line is a hook that raises a question or promises something. Say whether the script answers that question or delivers that promise by the end (hookAnswered).',
].join(' ')

export const summaryPrompt = (a: { system: string; script: string }): string =>
  `${a.system} ${SUMMARY_CHECK} Reply with summary and hookAnswered.\n\nScript you heard:\n${a.script}`

/** Step 2: compares what the viewer took away with what the topic was meant to say. */
export const MATCH_CHECK = [
  'A viewer heard a short video and summed it up in one sentence. Check that summary against what the short was meant to say.',
  'match is true only when the summary has the same main subject and the same point or payoff; small differences in wording are fine.',
  'When it does not match, say in gap what the viewer would miss or get wrong, naming the beat that causes it, in one sentence.',
].join(' ')

export const matchPrompt = (a: { intended: string; summary: string }): string =>
  `${MATCH_CHECK} Reply with match and gap (empty when match).\n\nWhat the short was meant to say: ${a.intended}\nThe viewer's summary: ${a.summary}`

/**
 * The safety check on a finished script. General explanation is allowed, because the Money, Fitness and Tech niches are
 * mostly that; advice about the viewer's own case, promised results, and false claims are not.
 */
export const POLICY_SYSTEM = [
  'Reject medical, financial, legal and political advice, hate and misinformation.',
  'Advice means telling the viewer what to do about their own health, money, legal or voting situation, or promising a result ("this cures", "guaranteed returns", "buy this stock").',
  'Explaining in general how something works, or what a launch or law is, is not advice and is fine. Reject a claim stated as fact that you know to be false or that nobody could know.',
].join(' ')

export const policyPrompt = (a: { system: string; banned: string; script: string }): string =>
  `${a.system}${a.banned ? ` Also reject: ${a.banned}.` : ''} Reply with ok, and a short reason if not ok.\n\nScript to review:\n${a.script}`
