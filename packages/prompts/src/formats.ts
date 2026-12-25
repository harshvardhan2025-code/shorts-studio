/**
 * What each topic format means (told to the model that groups topics) and how a script is written in it (added to the
 * script prompt together with the topic). The list of formats and which niche allows which is code: `packages/core/src/formats.ts`.
 */
export type FormatKey = 'news' | 'explainer' | 'tips' | 'review' | 'story' | 'meme' | 'music'

/** One line per format, given to the model that groups topics, so it knows what each one means. */
export const KIND_MEANING: Record<FormatKey, string> = {
  news: 'what just happened or was just announced (a launch, an update, an event), and why it matters to the viewer',
  explainer: 'how or why something works, one idea made clear with a concrete example',
  tips: 'one practical trick, fix or how-to the viewer can use today',
  review: 'a product, app or service judged, or two compared, with a clear verdict',
  story: 'a narrated story with characters (fiction, fable, history or a true account)',
  meme: 'a comedy or meme format: a joke, a relatable funny situation',
  music: 'songs, tunes or bhajans (made as a devotional story or verse told with its meaning)',
}

/** The rule for writing a script in each format. Factual formats say how the short is built, beat by beat. */
export const FORMAT_SCRIPT_RULES: Record<FormatKey, string> = {
  news: 'Format: news. A narrator tells the viewer what happened and why it matters to them. Build it as: the news in one line, what it is in plain words, why it matters to the viewer, what to watch or do next. No invented characters, no jokes. Use real names of products, companies and events. State only facts you are sure of; never invent numbers, prices, dates or quotes; when unsure, say what people are talking about instead of stating it as fact. Picture beats show the thing itself (the product, the place, the screen), not cartoon characters.',
  explainer: 'Format: explainer. A narrator explains one idea step by step with one concrete everyday example. Build it as: the question the viewer has, the simple answer, the example, the one thing to remember. No invented characters, no jokes. Picture beats show the thing being explained and the example.',
  tips: 'Format: tips. A narrator gives one practical trick or how-to: the problem, the steps, the result. Name the exact setting, button or step so the viewer can do it while watching. No invented characters, no jokes. Picture beats show each step clearly.',
  review: 'Format: review. A narrator judges a product, app or service, or compares two, on two or three things that matter, and ends with a clear verdict ("buy this if..., skip it if..."). Use real names. No invented characters, no jokes. Do not invent specs or prices.',
  story: 'Format: story. Write an original story with your own characters; never reuse another creator\'s characters, lines or plot. Build it as: who wants what, what goes wrong, the turn, and a payoff that answers the hook. Keep it to one situation the audience has met in their own life.',
  meme: 'Format: comedy. A short funny situation the audience recognises, with original characters and a clear punchline. Build it as: the situation everyone knows, it gets worse in the way the audience expects, then the surprise, with the punchline as the very last line. Each line reacts to the one before it. Keep it kind: no mocking of real people or groups.',
  music: 'Format: devotional or musical topic, told as a story or verse with its meaning, narrated (we cannot make a tune).',
}
