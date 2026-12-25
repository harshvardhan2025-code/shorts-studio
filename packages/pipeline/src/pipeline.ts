import { z } from 'zod'
import {
  ScriptSchema, ProScriptSchema, ClaritySchema, SummarySchema, MatchSchema, scriptLint, tooFragmented, MAX_AUTO_LENGTH_S, MY_VOICE_ID, scoreTopic, fingerprint, selectTopics, runChecks, hasFailure, redoStepFor, nextState, isAiGenerated,
  BudgetError, FORMAT_SCRIPT_RULES, PRO_CHECK_MAX_SECONDS, type ShortSettings, type VoiceSpec, PRO_MAX_SECONDS, type Character, type ResearchReport, type Script, type Shot, type ShortState, type Topic, type CheckResult, type RedoStep, type UsageItem,
} from '@shorts/core'
import { ENRICH_SYSTEM, policyRewrite, FRAMING, POLICY_SYSTEM, clarityRewrite, claritySystem, lengthOverride as lengthOverrideText, proLengthOverride, scriptSystem, topicBrief } from '@shorts/prompts'
import { Meter, ESTIMATE, type Providers, type SceneMedia, type WordTiming } from '@shorts/providers'

export interface Profile {
  name: string; niche: string; audience: string; tone: string; language: 'en' | 'hi'; bannedTopics: string[]
}
export interface Short {
  id: string; topic: Topic; state: ShortState; attempts: number; script?: Script; durationS?: number
  checks: CheckResult[]; aiGenerated: boolean; videoKey?: string; costUsd: number; error?: string
  /** Every paid call made for this short (model, units, price). Credits are charged from these. */
  usage: UsageItem[]
  /** Made with a video clip per scene (Pro). */
  pro?: boolean
}
/** How many provider calls of one kind run at the same time within one short. */
export interface Concurrency { voice: number; clips: number; images: number }
export const DEFAULT_CONCURRENCY: Concurrency = { voice: 3, clips: 4, images: 4 }

/**
 * Runs `fn` over `items`, at most `limit` at a time, and returns the results in the order of `items`. If one fails, no
 * new item starts, the ones already running finish (their paid calls are still recorded), and the first error is thrown.
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  let failed = false
  let firstError: unknown
  const worker = async () => {
    while (!failed && next < items.length) {
      const i = next++
      try { out[i] = await fn(items[i]!, i) } catch (e) { if (!failed) { failed = true; firstError = e } }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(Math.trunc(limit) || 1, items.length)) }, worker))
  if (failed) throw firstError
  return out
}

export interface RunOptions {
  /** What the user chose for this run (tone, audience, language, ...). The profile given to the pipeline already has it applied. */
  settings?: ShortSettings
  /**
   * The user's own cloned voice is on. `where` is their note on where to use it ("only the intro and the summary"); empty
   * means every narrated scene. The voice itself is held by the voice provider, which is told only the id `MY_VOICE_ID`.
   */
  myVoice?: { where: string }
  /** Parallel calls per short; defaults to `DEFAULT_CONCURRENCY`. */
  concurrency?: Partial<Concurrency>
  n: number; capUsdPerShort: number; recentFingerprints: string[]; retries?: number; log?: (m: string) => void; onUpdate?: (r: RunResult) => void
  /** Asked before each short. A returned reason (e.g. not enough credits) stops the run there. */
  beforeShort?: (isPro: boolean) => Promise<string | undefined>
  /** How many of the run's shorts are Pro (a video clip per scene). The last ones: Basic shorts are made first. */
  pro?: number
  /** Make no shorts at all unless there are enough good topics for every one. */
  requireAll?: boolean
  /**
   * Asked once the topics are chosen, before any short is made. `topics` is everything found, best first; `selected` is what
   * would be made. Returns the topics to make, in order (any of `topics`, at most `n`), or none to stop the run there.
   * Left out, the selected topics are made.
   */
  afterTopics?: (r: { topics: Topic[]; selected: Topic[] }) => Promise<Topic[]>
  /** Asked between steps. True stops the run there: the short being made is marked stopped and nothing after it starts. */
  shouldStop?: () => boolean
  /**
   * Continue a run the user stopped: skip finding topics, keep `result` (its topics and finished shorts), and make `topics`.
   * A topic whose script was already written (`scripts`, by topic id) starts at the voice.
   */
  resume?: { result: RunResult; topics: Topic[]; scripts?: Record<string, Script> }
  /** What the user asked to change, when a short is remade. */
  notes?: string
  /** Changes the picture seed, so a remake draws new pictures. */
  seedSalt?: string
  /**
   * Aim for a short of about this many seconds (3 to 60), for Basic and Pro alike. Replaces the usual length: the script
   * prompt is told the beats and word count, and the length check accepts 0.6 to 1.6 times this. Left out, a Basic short is
   * 20 to 60 s and a Pro short at most 20 s as before.
   */
  lengthS?: number
}

/**
 * The beats and spoken words that fit a target length. Words: 2.0 to 2.3 a second (measured 23 Dec 2026). Beats: about one per
 * 5 s, at least 2, because a spoken sentence of 8 to 12 words takes 4 to 5 s. Until 23 Dec 2026 it was one beat per 2.5 s, so a
 * 15 s short got 6 beats of about 5 words and came out as headings ("Stamp duty, repairs."), in English as much as in Hindi.
 */
export function lengthPlan(lengthS: number): { beats: number; wordsMin: number; wordsMax: number; minS: number; maxS: number } {
  const s = Math.max(3, Math.min(60, lengthS))
  return { beats: Math.max(2, Math.min(8, Math.round(s / 5))), wordsMin: Math.round(s * 2), wordsMax: Math.round(s * 2.3), minS: Math.max(3, Math.round(s * 0.6)), maxS: Math.round(s * 1.6) }
}
export { MAX_AUTO_LENGTH_S }
/** How much a chosen length is raised, once, when the script came out as headings: 15 s becomes 30 s (a Pro short stops at PRO_MAX_SECONDS). */
export const LENGTH_STEP_S = 15
export interface Enrichment { keywords: string[]; competitors: string[]; pillars: string[] }
export interface RunResult {
  enrich?: Enrichment; topics: Topic[]; selected: Topic[]; shorts: Short[]; discoverUsd: number; research?: ResearchReport
  /** Paid calls made while finding topics. */
  discoverUsage?: UsageItem[]
  /** Why the run stopped before making every selected short. */
  stopped?: string
  stoppedKind?: 'no_topics' | 'credits' | 'user'
}

/**
 * The characters in one beat. Taken from the beat's own list; if the model left it out, from any character
 * whose name appears in the beat's text or picture prompt. A script with one character always shows it.
 */
export function charactersIn(script: Script, beat: Script['beats'][number]): Character[] {
  const all = script.characters ?? []
  // A character who speaks a beat is in its picture, so the voice and the face belong to the same character.
  const listed = [...(beat.characters ?? []), ...(beat.speaker ? [beat.speaker] : [])].map((n) => n.trim().toLowerCase())
  const text = `${beat.text} ${beat.visual.prompt ?? ''} ${beat.visual.query}`.toLowerCase()
  const found = all.filter((c) => listed.includes(c.name.trim().toLowerCase()) || text.includes(c.name.trim().toLowerCase()))
  return found.length || all.length !== 1 ? found : all
}

/**
 * The picture prompt for one beat: the framing, then every character's fixed look word for word, then the scene.
 * Identical wording in every picture is the only thing that keeps a character looking the same.
 */
export function picturePromptOf(script: Script, beat: Script['beats'][number]): string {
  const scene = beat.visual.prompt ?? beat.visual.query
  const cast = charactersIn(script, beat)
  const framing = beat.shot ? FRAMING[beat.shot.framing] : undefined
  return [framing, cast.length ? cast.map((c) => `${c.name}: ${c.look.trim().replace(/[.\s]+$/, '')}`).join('. ') : undefined, scene].filter(Boolean).join('. ')
}

/** Scene 1 is the hook plus beat 1 (one picture), then one scene per beat. */
export function scenesOf(script: Script): { text: string; prompt: string; shot?: Shot; impact?: boolean; speaker?: string; ownVoice?: boolean }[] {
  return script.beats.map((b, i) => ({
    text: i === 0 ? `${script.hook} ${b.text}` : b.text,
    prompt: picturePromptOf(script, b),
    shot: b.shot, impact: b.impact,
    // Scene 1 mixes the hook with beat 1: a character says it only when the writer chose dialogue or mixed (older scripts
    // have no delivery, and a model that set a speaker on beat 1 there meant the story's first line, which the narrator reads).
    speaker: i === 0 && !(script.delivery === 'dialogue' || script.delivery === 'mixed') ? undefined : b.speaker?.trim() || undefined,
    ownVoice: b.ownVoice,
  }))
}

/**
 * Who voices a scene. A speaker that matches a character (ignoring case) is voiced as that character: the name is the id
 * (it keeps their voice the same in every scene) and the character's `voice` says how they sound. Anyone else, and the
 * narrator, is 'narrator' with the default narrator voice.
 */
export function voiceOf(script: Script, speaker?: string): { id: string; voice?: VoiceSpec } {
  const c = speaker ? script.characters?.find((x) => x.name.trim().toLowerCase() === speaker.trim().toLowerCase()) : undefined
  return c ? { id: c.name, voice: c.voice } : { id: 'narrator' }
}

/**
 * Which scenes the user's own voice reads. A scene with a speaking character keeps that character's voice. With no note
 * from the user, every other (narrated) scene is theirs. With a note, the script marks the beats (`ownVoice`); if the
 * writer marked none, every narrated scene is theirs, so turning the voice on never silently does nothing.
 */
export function ownVoiceScenes(script: Script, my: { where: string } | undefined): boolean[] {
  const scenes = scenesOf(script)
  if (!my) return scenes.map(() => false)
  const narrated = scenes.map((s) => !voiceOf(script, s.speaker).voice && voiceOf(script, s.speaker).id === 'narrator')
  const marked = my.where.trim() ? scenes.map((s, i) => !!s.ownVoice && narrated[i]!) : undefined
  return marked?.some(Boolean) ? marked : narrated
}

/** Same seed for every picture of one short, so they share a look. */
const seedOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % 1_000_000
/** Pause between scenes when the voice provider doesn't say how long a clip is. */
const SCENE_GAP_S = 0.15

const EnrichSchema = z.object({ keywords: z.array(z.string()), competitors: z.array(z.string()), pillars: z.array(z.string()) })
const PolicySchema = z.object({ ok: z.boolean(), reason: z.string().optional() })

/** Why a short or run stopped when the user pressed Stop. */
export const STOPPED_BY_USER = 'You stopped the run.'
export class StoppedError extends Error { constructor() { super(STOPPED_BY_USER) } }

export async function runPipeline(profile: Profile, p: Providers, opts: RunOptions): Promise<RunResult> {
  const result: RunResult = opts.resume
    ? { ...structuredClone(opts.resume.result), stopped: undefined, stoppedKind: undefined }
    : { topics: [], selected: [], shorts: [], discoverUsd: 0 }
  // Every log line is a progress event: push a fresh snapshot to the UI.
  const o: RunOptions = { ...opts, log: (m) => { opts.log?.(m); opts.onUpdate?.(structuredClone(result)) } }
  const log = o.log!
  const runMeter = new Meter(Infinity)
  const stopHere = () => { result.stopped = STOPPED_BY_USER; result.stoppedKind = 'user'; log('stopped'); log('done'); return result }

  if (o.resume) return makeShorts(profile, p, o, result, o.resume.topics)

  log('enrich')
  const ins = await runMeter.call('llm', ESTIMATE.llm, () => p.llm.json({
    task: 'enrich', model: 'fast', schema: EnrichSchema,
    system: ENRICH_SYSTEM,
    prompt: JSON.stringify(profile),
  }))
  result.enrich = ins.data
  log('discover')
  const found = await runMeter.call('research', ESTIMATE.research, () => p.research.discover(ins.data.keywords, profile.niche, o.n))
  const topics: Topic[] = found.topics.map((t, i) => ({
    id: `t${i + 1}`, title: t.title, angle: t.angle, hook: t.hook, sources: t.sources, ...(t.kind ? { kind: t.kind } : {}),
    score: t.score ?? scoreTopic(t), fingerprint: fingerprint(t.title),
  }))
  result.topics = topics; result.discoverUsd = runMeter.spent; result.research = found.report; result.discoverUsage = runMeter.usage
  if (o.shouldStop?.()) return stopHere()
  log('select')
  const selected = selectTopics(topics, { n: o.n, banned: profile.bannedTopics, recent: o.recentFingerprints })
  result.selected = selected
  if (o.requireAll && selected.length < o.n) {
    result.stoppedKind = 'no_topics'
    result.stopped = `Fewer than ${o.n} topics passed: most ideas were outside your niche, on banned topics or too close to recent shorts.`
    log('stopped'); log('done')
    return result
  }

  let chosen = selected
  if (o.afterTopics) {
    log('review')
    chosen = (await o.afterTopics({ topics, selected })).slice(0, o.n)
    result.selected = chosen
    if (!chosen.length) { result.stopped = 'You stopped the run before any short was made.'; log('stopped'); log('done'); return result }
  }
  if (o.shouldStop?.()) return stopHere()
  return makeShorts(profile, p, o, result, chosen)
}

/** Makes one short per topic, in order; the last `o.pro` of them are Pro. Stops early for credits or when the user stops. */
async function makeShorts(profile: Profile, p: Providers, o: RunOptions, result: RunResult, chosen: Topic[]): Promise<RunResult> {
  const log = o.log!
  const proFrom = chosen.length - Math.min(o.pro ?? 0, chosen.length)
  for (const [i, t] of chosen.entries()) {
    const pro = i >= proFrom
    if (o.shouldStop?.()) { result.stopped = STOPPED_BY_USER; result.stoppedKind = 'user'; log('stopped'); break }
    const stop = await o.beforeShort?.(pro)
    if (stop) { result.stopped = stop; result.stoppedKind = 'credits'; log('stopped'); break }
    try {
      await produceShort(profile, t, p, o, result.shorts, pro)
    } catch (e) {
      if (!(e instanceof StoppedError)) throw e
      result.stopped = STOPPED_BY_USER; result.stoppedKind = 'user'; log('stopped'); break
    }
  }
  log('done')
  return result
}

/** The words the viewer will hear, scene by scene. */
const spokenText = (s: Script) => scenesOf(s).map((x) => x.text).join('\n')

/**
 * Asks a second reader whether the script is easy to follow when heard once. Returns what to fix, or nothing when it is
 * clear. One try, and a failed check never fails the short: it only means the script is not rewritten.
 */
async function clarityProblems(p: Providers, meter: Meter, profile: Profile, script: Script): Promise<string[]> {
  try {
    const r = await meter.call('llm', ESTIMATE.llm, () => p.llm.json({
      task: 'clarity', model: 'fast', schema: ClaritySchema,
      system: claritySystem(profile),
      prompt: spokenText(script),
    }))
    return r.data.clear ? [] : r.data.problems.map((x) => x.trim()).filter(Boolean).slice(0, 3)
  } catch (e) {
    if (e instanceof BudgetError) throw e
    return []
  }
}

/**
 * A comprehension test: a reader who sees only the spoken words says what the short is about and whether its hook was
 * answered, then that summary is compared with what the topic was meant to say. Returns what to fix. Like the clarity read
 * it never fails the short; only a spent budget stops it.
 */
async function comprehensionProblems(p: Providers, meter: Meter, profile: Profile, topic: Topic, script: Script): Promise<string[]> {
  try {
    const s = (await meter.call('llm', ESTIMATE.llm, () => p.llm.json({
      task: 'summary', model: 'fast', schema: SummarySchema, system: claritySystem(profile), prompt: spokenText(script),
    }))).data
    const out: string[] = []
    if (!s.hookAnswered) out.push('The hook raises a question or promise that the script never answers: make the last beat answer it in plain words')
    try {
      const m = (await meter.call('llm', ESTIMATE.llm, () => p.llm.json({
        task: 'match', model: 'fast', schema: MatchSchema, system: '', prompt: JSON.stringify({ intended: `${topic.title}. ${topic.angle}`, summary: s.summary }),
      }))).data
      if (!m.match && m.gap.trim()) out.push(`A viewer who heard it once understood it as "${s.summary.trim()}", not what was meant. ${m.gap.trim()}`)
    } catch (e) { if (e instanceof BudgetError) throw e }
    return out
  } catch (e) {
    if (e instanceof BudgetError) throw e
    return []
  }
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

async function retry<T>(n: number, fn: () => Promise<T>): Promise<T> {
  let last: unknown
  for (let i = 0; i < n; i++) {
    try { return await fn() } catch (e) { if (e instanceof BudgetError) throw e; last = e }
  }
  throw last
}

/** Makes one short again for the same topic, with the user's notes and what the checks found. */
export async function remakeShort(profile: Profile, topic: Topic, p: Providers, opts: Omit<RunOptions, 'n'>): Promise<Short> {
  return produceShort(profile, topic, p, { ...opts, n: 1 }, [], (opts.pro ?? 0) > 0)
}

async function produceShort(profile: Profile, topic: Topic, p: Providers, o: RunOptions, shorts: Short[], pro = false): Promise<Short> {
  const log = o.log ?? (() => {})
  const meter = new Meter(o.capUsdPerShort)
  const tries = o.retries ?? 3
  // The run option wins; otherwise the user's length setting (0 = automatic).
  // A script written earlier (Continue) keeps the length it was written for, which may have been raised.
  let lengthS = o.resume?.scripts?.[topic.id]?.targetS ?? o.lengthS ?? (o.settings?.lengthS || undefined)
  // A Pro short is at most 20 s whatever length was chosen: its clips are paid per second, and the estimate and cap assume 20.
  if (pro && lengthS && lengthS > PRO_MAX_SECONDS) lengthS = PRO_MAX_SECONDS
  const conc: Concurrency = { ...DEFAULT_CONCURRENCY, ...o.concurrency }
  const short: Short = { id: `short-${topic.id}`, topic, pro: pro && !!p.sceneClips, state: 'queued', attempts: 0, checks: [], aiGenerated: false, costUsd: 0, usage: meter.usage }
  shorts.push(short)

  let script: Script | undefined
  /** One voice clip per scene, with its length and its words timed inside the clip. */
  let voices: { audio: Uint8Array; words: WordTiming[]; durationS: number }[] = []
  let clips: { id: string; bytes: Uint8Array }[] = []
  let aiClips = 0
  let from: RedoStep = 'scripting'
  // Continuing a stopped run: a script already written is kept, and the short starts at the voice.
  const given = o.resume?.scripts?.[topic.id]
  if (given) { script = given; short.script = given; from = 'voicing' }
  const halt = () => { if (o.shouldStop?.()) throw new StoppedError() }
  const seed = seedOf((topic.fingerprint || topic.title) + (o.seedSalt ?? ''))
  /** A redo that keeps the picture description doesn't pay for the same picture twice. */
  const imageCache = new Map<string, Uint8Array>()
  /** The safety verdict on the current script. Asked as soon as the script is written, so nothing paid is made for a rejected one. */
  let policy: { ok: boolean; reason?: string } | undefined
  const policyOf = async (s: Script) => (await meter.call('llm', ESTIMATE.llm, () => p.llm.json({
    task: 'policy', model: 'fast', schema: PolicySchema,
    system: POLICY_SYSTEM, prompt: JSON.stringify(s),
  }))).data

  try {
    while (true) {
      if (from === 'scripting') {
        halt(); short.state = 'scripting'; log(`${short.id} script`)
        // The format decides how the script is written: a news or tips topic gets a narrator and no invented cast; older topics have none and stay stories.
        const briefFor = (len: number | undefined) => topicBrief({
          title: topic.title, angle: topic.angle, hook: topic.hook, formatRule: FORMAT_SCRIPT_RULES[topic.kind ?? 'story'], notes: o.notes, ownVoiceWhere: o.myVoice?.where,
          lengthOverride: len ? lengthOverrideText({ seconds: len, ...lengthPlan(len) }) : pro ? proLengthOverride(PRO_MAX_SECONDS) : undefined,
        })
        const writeScript = async (extra = '', len = lengthS) => (await retry(tries, () => meter.call('llm', ESTIMATE.llm, () => p.llm.json({
          task: 'script', model: 'smart', schema: pro || len ? ProScriptSchema : ScriptSchema, attempt: short.attempts + 1,
          system: scriptSystem(profile),
          prompt: briefFor(len) + extra,
        })))).data
        script = await writeScript()
        // A short is heard once, so a second reader checks it is easy to follow; if not, it is rewritten once, with what to fix.
        log(`${short.id} script polish`)
        // Three readers, each for what it is good at: free code for what can be counted (long sentences, a teasing hook, written
        // words), a clarity read, and a comprehension test. Their problems go into one rewrite.
        const [clarity, understood] = await Promise.all([clarityProblems(p, meter, profile, script), comprehensionProblems(p, meter, profile, topic, script)])
        const problems = [...scriptLint(script), ...understood, ...clarity].slice(0, 6)
        // A chosen length the topic does not fit as full sentences (the draft came out as headings): the rewrite gets more time, once,
        // up to MAX_AUTO_LENGTH_S. The run dialog says so next to the length.
        const ceiling = pro ? Math.min(PRO_MAX_SECONDS, MAX_AUTO_LENGTH_S) : MAX_AUTO_LENGTH_S
        const raised = lengthS && lengthS < ceiling && tooFragmented(script) ? Math.min(ceiling, lengthS + LENGTH_STEP_S) : undefined
        if (raised) problems.unshift(`The topic did not fit in ${lengthS} seconds as full sentences, so this short is now ${raised} seconds: use the beats and words given for ${raised} seconds`)
        if (problems.length) {
          log(`${short.id} script rewrite: ${problems.length} to fix${raised ? `, length ${lengthS} s → ${raised} s` : ''}`)
          try {
            script = await writeScript(clarityRewrite({ problems: problems.slice(0, 6), draft: spokenText(script) }), raised ?? lengthS)
            if (raised) { lengthS = raised; script = { ...script, targetS: raised } }
          } catch (e) { if (e instanceof BudgetError) throw e /* otherwise the first draft stands */ }
        }
        // Shown to the user as soon as it is written, while the video is still being made.
        short.script = script; log(`${short.id} script ready`)
        // Safety check on the script, before any voice, picture or clip is paid for. A rejected script is rewritten once with the
        // reason; if it is still rejected the short stops here, having spent only the text calls.
        policy = await policyOf(script)
        if (!policy.ok) {
          log(`${short.id} script rewrite: safety`)
          try {
            script = await writeScript(policyRewrite({ reason: policy.reason ?? 'no reason given', draft: spokenText(script) }))
            short.script = script
            policy = await policyOf(script)
          } catch (e) { if (e instanceof BudgetError) throw e /* otherwise the first draft stands, and stays rejected */ }
        }
        if (!policy.ok) {
          short.state = 'failed'
          short.error = `Not made: the safety check rejected the script (${policy.reason ?? 'no reason given'}). Nothing was spent on voice, pictures or clips. Try again to write a new script.`
          break
        }
      }
      if (from === 'scripting' || from === 'voicing') {
        halt(); short.state = 'voicing'; log(`${short.id} voice`)
        // Scenes are voiced side by side; the results keep the script's order.
        const who = (name?: string) => voiceOf(script!, name)
        const mine = ownVoiceScenes(script!, o.myVoice)
        voices = await mapLimit(scenesOf(script!), conc.voice, async (scene, i) => {
          const speaker = mine[i] ? { id: MY_VOICE_ID, voice: undefined } : who(scene.speaker)
          const v = await retry(tries, () => meter.call('tts', ESTIMATE.tts, () => p.tts.speak(scene.text, speaker.id, script!.language, speaker.voice)))
          return { audio: v.audio, words: v.words, durationS: v.durationS ?? (v.words.at(-1)?.endS ?? 0) + SCENE_GAP_S }
        })
      }
      // Each scene lasts as long as its voice: keep that on the script, so the script view can say when each scene plays.
      script = { ...script!, sceneSeconds: voices.map((v) => +v.durationS.toFixed(2)) }
      short.script = script
      // Scenes play end to end, so each scene's words move by the length of the scenes before it.
      const words: WordTiming[] = []
      let offset = 0
      for (const v of voices) {
        for (const w of v.words) words.push({ word: w.word, startS: +(w.startS + offset).toFixed(3), endS: +(w.endS + offset).toFixed(3) })
        offset += v.durationS
      }
      const voiceBytes = concatBytes(voices.map((v) => v.audio))

      // Visuals always rerun: any earlier redo changes the script or timings they depend on.
      halt(); short.state = 'visuals'; log(`${short.id} visuals`)
      clips = []; aiClips = 0
      const used = new Set<string>()
      if (pro && p.sceneClips) {
        const gen = p.sceneClips
        // One clip per scene, side by side (each takes a minute or more); they are joined in scene order below.
        const made = await mapLimit(scenesOf(script!), conc.clips, async (scene, i) => {
          const key = `clip:${scene.prompt}:${Math.ceil(voices[i]!.durationS)}:${script!.style ?? ''}`
          let bytes = imageCache.get(key)
          if (!bytes) {
            bytes = (await retry(tries, () => meter.call('video', ESTIMATE.sceneClip, () => gen.generate(scene.prompt, { seconds: voices[i]!.durationS, width: 1080, height: 1920, style: script!.style })))).file
            imageCache.set(key, bytes)
          }
          return { id: `clip-${i}`, bytes }
        })
        clips.push(...made); aiClips += made.length
      } else if (p.images) {
        const images = p.images
        const made = await mapLimit(scenesOf(script!), conc.images, async (scene, i) => {
          const key = `${scene.prompt}:${script!.style ?? ''}`
          let bytes = imageCache.get(key)
          if (!bytes) {
            bytes = (await retry(tries, () => meter.call('image', ESTIMATE.image, () => images.generate(scene.prompt, { seed, width: 1080, height: 1920, style: script!.style })))).file
            imageCache.set(key, bytes)
          }
          return { id: `img-${i}`, bytes }
        })
        clips.push(...made); aiClips += made.length
      } else for (const b of script!.beats) {
        if (b.visual.kind === 'ai') {
          const g = await retry(tries, () => meter.call('videoGen', ESTIMATE.videoGen, () =>
            p.videoGen.generate(b.visual.prompt ?? b.visual.query, { model: 'default', seconds: 4, aspect: '9:16' })))
          clips.push({ id: `ai-${clips.length}`, bytes: g.file }); aiClips++
        } else {
          const found = await retry(tries, () => meter.call('stock', 0, async () => ({
            usd: 0, r: await p.stock.search(b.visual.query, { orientation: 'portrait', minSec: 3 }),
          })))
          const pick = found.r.find((c) => !used.has(c.id))
          if (pick) { used.add(pick.id); clips.push({ id: pick.id, bytes: new TextEncoder().encode(pick.url) }) }
        }
      }
      halt(); short.state = 'rendering'; log(`${short.id} render`)
      const scenePlan = scenesOf(script!)
      const useClips = pro && !!p.sceneClips
      const scenes: SceneMedia[] | undefined = useClips || p.images
        ? voices.map((v, i) => ({ audio: v.audio, durationS: v.durationS, words: v.words, [useClips ? 'video' : 'image']: clips[i]!.bytes, shot: scenePlan[i]?.shot, impact: scenePlan[i]?.impact }))
        : undefined
      const out = await retry(tries, () => meter.call('render', ESTIMATE.render, () => p.renderer.render({
        script: script!, voice: voiceBytes, words, clips: clips.map((c) => c.bytes), scenes,
      })))

      halt(); short.state = 'checking'; short.attempts++; log(`${short.id} check (attempt ${short.attempts})`)
      // Already asked when the script was written; only a resumed script (written in an earlier run) is checked here.
      policy ??= await policyOf(script!)
      short.checks = runChecks({
        script: script!, durationS: out.durationS,
        durationLimits: lengthS ? { minS: lengthPlan(lengthS).minS, maxS: lengthPlan(lengthS).maxS } : pro && p.sceneClips ? { minS: 10, maxS: PRO_CHECK_MAX_SECONDS } : undefined, firstWordAtS: out.firstWordAtS, clips: clips.map((c) => c.id),
        topicFingerprint: topic.fingerprint, recentFingerprints: o.recentFingerprints, policy,
        width: out.width, height: out.height, loudnessLufs: out.loudnessLufs, fileBytes: out.file.byteLength,
      })
      short.script = script; short.durationS = out.durationS
      short.aiGenerated = isAiGenerated({ aiClips, aiVoice: true })
      short.pro = pro && !!p.sceneClips

      if (!hasFailure(short.checks)) {
        short.state = nextState('checking', { type: 'checks_pass' }, short.attempts)
        short.videoKey = `${short.id}-v${short.attempts}.mp4`
        await p.storage.put(short.videoKey, out.file)
        break
      }
      const redo = redoStepFor(short.checks)
      short.state = nextState('checking', { type: 'checks_fail', redo }, short.attempts)
      if (short.state === 'needs_attention') {
        // Kept so the user can watch what was wrong. Only ready shorts can ever be scheduled.
        short.videoKey = `${short.id}-v${short.attempts}.mp4`
        await p.storage.put(short.videoKey, out.file)
        break
      }
      from = redo
    }
  } catch (e) {
    if (e instanceof StoppedError) { short.state = 'failed'; short.error = STOPPED_BY_USER; short.costUsd = +meter.spent.toFixed(4); throw e }
    short.state = nextState(short.state, { type: 'retries_used' })
    short.error = e instanceof Error ? e.message : String(e)
  }
  short.costUsd = +meter.spent.toFixed(4)
  return short
}
