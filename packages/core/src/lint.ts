import type { Script } from './script'

/** Longest spoken sentence a viewer can hold when it is heard once, at speed (the prompt asks for about 12). */
export const MAX_SENTENCE_WORDS = 16
export const MAX_HOOK_WORDS = 12

/** A hook that promises a secret or a surprise instead of saying what the short is about. */
const TEASE_EN = /\b(secret|you won'?t believe|what (?:happened|happens) next|this one (?:thing|trick)|nobody tells you|shocking)\b/i
const TEASE_HI = ['राज़', 'राज', 'सीक्रेट', 'यकीन नहीं', 'आगे क्या हुआ']
/** Written, formal or bookish words that nobody says out loud. A short list of the clearest cases, not a dictionary. */
const BOOKISH_EN = /\b(utili[sz]e|commence|endeavou?r|subsequently|furthermore|moreover|nevertheless|aforementioned|albeit|whereby)\b/i
const BOOKISH_HI = ['तत्पश्चात', 'उपरांत', 'अत्यंत', 'अथवा', 'किंतु', 'यद्यपि', 'अतः', 'तथा', 'संपूर्ण', 'सम्पूर्ण', 'प्रतीत']

const words = (s: string) => s.trim().split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t))

/** A beat shorter than this is a heading ("Stamp duty, repairs."), not something a person says. */
export const MIN_BEAT_WORDS = 5
/** The beats that are headings or labels, not spoken sentences. */
export const fragmentBeats = (script: Pick<Script, 'beats'>): string[] => script.beats.map((b) => b.text).filter((t) => words(t).length < MIN_BEAT_WORDS)
/**
 * True when the script reads as a list of headings: 2 or more fragment beats. One short punchy
 * beat is fine. Seen on 23 Dec 2026: a 15 s script of 6 beats came out as "खरीद के खर्च।", "स्टाम्प ड्यूटी, रखरखाव।"...
 */
export const tooFragmented = (script: Pick<Script, 'beats'>): boolean => {
  return fragmentBeats(script).length >= 2
}
const sentencesOf = (s: string) => s.split(/(?<=[.!?।…])\s+|\n+/).map((x) => x.trim()).filter(Boolean)
const quote = (s: string) => `"${words(s).slice(0, 6).join(' ')}…"`

/**
 * Free checks on the words a viewer will hear, for things that can be counted. Returns what to fix, worst first, at most 4.
 * Not a pass or fail: the problems go to the one rewrite, with what a second reader and a comprehension test found.
 */
export function scriptLint(script: Pick<Script, 'hook' | 'beats' | 'language'>): string[] {
  const out: { weight: number; text: string }[] = []
  const lines = [script.hook, ...script.beats.map((b) => b.text)]
  for (const line of lines) {
    for (const sentence of sentencesOf(line)) {
      const n = words(sentence).length
      if (n > MAX_SENTENCE_WORDS) out.push({ weight: n, text: `The sentence ${quote(sentence)} is ${n} words long: split it into sentences of at most 12 words` })
    }
  }
  if (tooFragmented(script)) {
    const f = fragmentBeats(script)
    out.push({ weight: 40, text: `${f.length} beats are headings, not sentences (${f.slice(0, 2).map(quote).join(', ')}): make each beat one full spoken sentence with a verb, the way a person says it out loud` })
  }
  const hookWords = words(script.hook).length
  if (hookWords > MAX_HOOK_WORDS) out.push({ weight: 20, text: `The hook is ${hookWords} words: make it at most ${MAX_HOOK_WORDS}` })
  if (TEASE_EN.test(script.hook) || TEASE_HI.some((t) => script.hook.includes(t))) {
    out.push({ weight: 30, text: `The hook ${quote(script.hook)} teases a secret or a surprise: say plainly what the short is about` })
  }
  const spoken = lines.join(' ')
  const bookish = BOOKISH_EN.exec(spoken)?.[0] ?? BOOKISH_HI.find((w) => spoken.includes(w))
  if (bookish) out.push({ weight: 10, text: `"${bookish}" is a written word that nobody says out loud: use the everyday word` })
  return out.sort((a, b) => b.weight - a.weight).slice(0, 4).map((x) => x.text)
}
