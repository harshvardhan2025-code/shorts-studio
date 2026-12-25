/**
 * Script writing. The model answers in the script JSON shape (hook, beats, characters, ...), so these prompts are about
 * what to write, not how to format the answer.
 */

/** The languages a run can use. The pipeline's profile holds the short code. */
export const LANGUAGE_NAME: Record<'en' | 'hi', string> = {
  en: 'English (plain spoken English)',
  hi: 'Hindi (everyday spoken Hindi with common English words mixed in, written in Devanagari)',
}

/**
 * What makes a script easy to follow. A short is heard once, at speed, so these rules are about the ear, not the page.
 * `CLARITY_CHECK` (review.ts) tests the same things on the finished script.
 */
export const CLARITY_RULES = [
  'Write for the ear: the viewer hears this once, at speed, and cannot re-read. One idea only, named in the hook and paid off in the last beat.',
  'Speak the way people talk: spoken sentences of at most 12 words (split anything longer), everyday words a 12-year-old knows, no jargon or bookish words. In Hindi use everyday spoken Hindi, with the English words people really use mixed in (Hinglish), never formal or Sanskritised Hindi. In English use plain spoken English.',
  'Make it relatable: start from a situation the audience in the system line knows from their own day (their phone, money, food, school, commute, family), so they think "that is me". Prefer one concrete example, name or number over a general statement. At most one new fact per beat. The first time a product, term or name comes up, say in a few words what it is.',
  'Each beat does one job (set up, complication, turn, payoff) and the cause leads to the effect in plain words, so someone who looks away for a second still follows. End with a clear one-line payoff or takeaway, not a vague moral.',
  'Do not open with filler such as "Did you know" or "Today we will".',
].join(' ')

/** The rules every script is written under. The topic's format rule (formats.ts) is added after them with the topic. */
export const SCRIPT_RULES = [
  'Write the script in the format given with the topic (news, explainer, tips, review, story, comedy or music) and follow that format\'s rule. Everything must be your own wording: never reuse another creator\'s characters, lines or plot. Be funny only in the comedy format.',
  'No suffering or violence. Do not present invented events as real.',
  'hook: at most 12 words, and in the first 3 seconds it gives the viewer a reason to stay: a surprising specific fact, a question about their own day, or the problem they have. Never tease: no "secret", no "you won\'t believe", no question the short does not answer. Say plainly what the short is about, and answer the hook by the last beat. 5 to 8 beats. 60 to 110 spoken words in total (hook and beats), about 30 to 40 seconds.',
  'onScreen text at most 40 characters. title at most 90 characters, specific to the topic, naming the real subject, never a promise the short does not keep. 3 to 8 hashtags: one broad, the rest about this topic. cta is one short line that fits the topic ("Save this for later", "Try it tonight"), never "like and subscribe". visual.kind is "ai"; visual.query and visual.prompt are in English.',
  // Picture planning: the picture model cannot remember a character, so every picture must repeat the same words for it.
  'characters: in a story or comedy, list everyone who appears (at most 4); in news, explainer, tips and review there is usually no cast, so leave characters empty unless a real person or one presenter appears, and put the real things (the phone, the app screen, the dish) in visual.prompt. Each character has a name and one fixed look in English: species or kind, colour, size, clothes and one or two marks that set it apart (for example "a small brown mouse with big round ears and a red scarf"). Make characters clearly different from each other in kind and colour, and put at most 3 in one picture.',
  'characters[].voice: how that character sounds: gender (male or female), age (child, young, adult or elder) and tone, two or three English words such as "deep, gruff" or "playful, high". A small creature or a baby is a child; an old animal is an elder.',
  'delivery: choose how this topic is told, from the topic itself. "narrated": one narrator tells it (always for news, explainer, tips, review and music, and for a story where nobody would talk). "dialogue": the characters tell it in their own words and the narrator says nothing, or only the first line to set the scene; best for comedy and for a story with two or more characters who answer each other. "mixed": the narrator links the story and the characters speak at its key moments. For a story or comedy with characters who would talk, do not default to "narrated": pick "dialogue" or "mixed", whichever makes this topic work best.',
  'beat.speaker (only when delivery is dialogue or mixed): set it to the name of the character talking, exactly as in characters, and write the beat as their own words in the first person ("I am small, but I will help you"). One beat is one character\'s line, one short sentence of at most 12 words, so lines can answer each other. In dialogue at least half of the beats have a speaker. In mixed, 2 or more beats do and the narrator keeps the rest. The speaker must also be in that beat\'s characters, and beats must not be the narrator describing what a character says. A beat without a speaker is the narrator\'s. Beat 1 is said together with the hook as one line: give beat 1 a speaker only when the hook and beat 1 are both that character\'s own words; otherwise leave it out and the narrator opens the story. In narrated, leave speaker out everywhere. In dialogue every character in characters speaks at least once, and the lines are a real exchange: each line answers, questions, teases or reacts to the line before it, and the last line is the punchline or the payoff. Never open a character\'s line by naming what they are doing ("I am the lion and I roar"); say what they want or feel.',
  'style: the look of every picture in this short, chosen for this topic and audience, in 6 to 15 English words. Real things (a phone, an app screen, a dish, a place) look best as clean, realistic photographs or simple clear graphics; a story for children as a warm storybook illustration; comedy as a bright, playful cartoon; a devotional or festival topic as a soft, glowing painting. Describe the medium, light and colour only. Do not write about text, subtitles or the picture shape: those are added for you.',
  'beat.characters: the names of the characters in that beat\'s picture, exactly as in characters. In visual.prompt describe only the place, the action and the light, never the characters\' looks.',
  'beat.shot: framing is wide, medium or close. camera is push_in (slowly toward the subject), pull_out, pan_left or pan_right. focus is where the subject sits in the picture, x and y from 0 (left, top) to 1 (right, bottom). Vary the framing from beat to beat.',
  'Set beat.impact to true on the one beat with the biggest moment, and on no other.',
  CLARITY_RULES,
].join(' ')

/** The opening of the script request: who it is for. */
export const scriptSystem = (p: { language: 'en' | 'hi'; tone: string; audience: string }): string =>
  `Write a vertical short video script in ${LANGUAGE_NAME[p.language]}. Tone: ${p.tone}. Audience: ${p.audience}.`

/** The whole script request sent to the text model: system line, rules, the structure found in discovery for this format (if any), then the topic brief. */
export const scriptRequest = (a: { system: string; pattern?: string | null; topic: string; facts?: string | null }): string =>
  `${a.system} ${SCRIPT_RULES}${a.pattern ? `\n\nFollow this structure, learned from popular Shorts in the same format:\n${a.pattern}` : ''}\n\nTopic: ${a.topic}${a.facts ? `\n\n${a.facts}` : ''}`

/**
 * A topic researched from the user's idea on the web (no trending Shorts were found): the articles it came from are the only
 * facts the script may state.
 */
export const ideaFacts = (facts: { text: string; sources: { site: string; date: string | null }[] }[]): string =>
  `Facts you may use: this topic was researched on the web, and each fact below was checked against its sources. Every number, rate, price, date, name or quote in the script must come from these facts; if they do not give one, say it without a number. Never invent facts.\n${facts.map((f) => `- ${f.text} (${f.sources.map((x) => (x.date ? `${x.site}, ${x.date}` : x.site)).join('; ')})`).join('\n')}`

/** The topic brief: what the short is about, and the rule for its format. The extras are added only when they apply. */
export const topicBrief = (a: {
  title: string; angle: string; hook: string; formatRule: string
  /** Replaces the usual length (a Basic short of 30 to 40 s, or Pro's 20 s). */
  lengthOverride?: string
  /** What the user asked to change when the short is remade. */
  notes?: string
  /** Where the creator reads in their own voice (empty = not used). */
  ownVoiceWhere?: string
}): string =>
  `${a.title}. Angle: ${a.angle}. Hook idea: ${a.hook}\n${a.formatRule}${a.lengthOverride ?? ''}`
  + (a.notes ? `\nChange this compared with the last version: ${a.notes}` : '')
  + (a.ownVoiceWhere?.trim() ? `\nThe creator reads some of this in their own voice. They said where: "${a.ownVoiceWhere.trim().slice(0, 300)}". Set ownVoice to true on exactly the beats that match this (the hook is part of beat 1) and leave it out on the rest.` : '')

/** A length chosen by the user (3 to 60 s): beats and words come from `lengthPlan` in the pipeline. */
export const lengthOverride = (a: { seconds: number; beats: number; wordsMin: number; wordsMax: number }): string =>
  ` LENGTH OVERRIDE (replaces the beat and word counts above): this short is about ${a.seconds} seconds. Write the hook and exactly ${a.beats} beats, ${a.wordsMin} to ${a.wordsMax} spoken words in total.${SHORT_SENTENCES(Math.round(((a.wordsMin + a.wordsMax) / 2) / (a.beats + 1)))}`

/** Short lengths: few words, so the model wrote headings ("Stamp duty, repairs.") instead of sentences. One point, said in full sentences. */
const SHORT_SENTENCES = (wordsPerLine: number): string =>
  ` The hook and each beat are ONE complete spoken sentence of about ${wordsPerLine} words, with a verb, the way a person says it out loud: never a heading, a label or a list of nouns. With this little time make ONE point from the angle, not a list of several. The last beat states that point plainly: what the viewer should remember or do.`

/** Pro shorts have one video clip per scene, so they are short. */
export const proLengthOverride = (maxSeconds: number): string =>
  ` LENGTH OVERRIDE (replaces the beat and word counts above): this short is at most ${maxSeconds} seconds. Write the hook and exactly 3 or 4 beats, 35 to 50 spoken words in total.${SHORT_SENTENCES(10)}`

/** Appended to the topic brief to rewrite a script the safety check rejected (it runs on the script, before any paid media). */
export const policyRewrite = (a: { reason: string; draft: string }): string =>
  `\nThe safety check rejected the first draft: ${a.reason}. The first draft:\n${a.draft}\nWrite the script again so it explains in general, gives no advice about the viewer's own health, money, legal or voting situation, promises no result, and states no claim you know to be false. Keep the same topic and all the other rules.`

/** Appended to the topic brief to rewrite a script a second reader found hard to follow. */
export const clarityRewrite = (a: { problems: string[]; draft: string }): string =>
  `\nA first draft of this script was hard to follow: ${a.problems.join('; ')}. The first draft:\n${a.draft}\nWrite the script again so every line is easy to follow when heard once. Keep the same topic and all the other rules.`
