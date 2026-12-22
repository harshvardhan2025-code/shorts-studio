import { z } from 'zod'
import {
  ScriptSchema, ProScriptSchema, scoreTopic, fingerprint, selectTopics, runChecks, hasFailure, redoStepFor, nextState, isAiGenerated,
  BudgetError, PRO_CHECK_MAX_SECONDS, PRO_MAX_SECONDS, type Character, type ResearchReport, type Script, type Shot, type ShortState, type Topic, type CheckResult, type RedoStep, type UsageItem,
} from '@shorts/core'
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
export interface RunOptions {
  n: number; capUsdPerShort: number; recentFingerprints: string[]; retries?: number; log?: (m: string) => void; onUpdate?: (r: RunResult) => void
  /** Asked before each short. A returned reason (e.g. not enough credits) stops the run there. */
  beforeShort?: (isPro: boolean) => Promise<string | undefined>
  /** How many of the run's shorts are Pro (a video clip per scene). The last ones: Basic shorts are made first. */
  pro?: number
  /** Make no shorts at all unless there are enough good topics for every one. */
  requireAll?: boolean
  /** What the user asked to change, when a short is remade. */
  notes?: string
  /** Changes the picture seed, so a remake draws new pictures. */
  seedSalt?: string
}
export interface Enrichment { keywords: string[]; competitors: string[]; pillars: string[] }
export interface RunResult {
  enrich?: Enrichment; topics: Topic[]; selected: Topic[]; shorts: Short[]; discoverUsd: number; research?: ResearchReport
  /** Paid calls made while finding topics. */
  discoverUsage?: UsageItem[]
  /** Why the run stopped before making every selected short. */
  stopped?: string
  stoppedKind?: 'no_topics' | 'credits'
}

const FRAMING: Record<string, string> = {
  wide: 'wide establishing shot, the whole scene visible',
  medium: 'medium shot, characters seen from the waist up or at full body',
  close: 'close-up shot, the face fills the frame',
}

/**
 * The characters in one beat. Taken from the beat's own list; if the model left it out, from any character
 * whose name appears in the beat's text or picture prompt. A script with one character always shows it.
 */
export function charactersIn(script: Script, beat: Script['beats'][number]): Character[] {
  const all = script.characters ?? []
  const listed = (beat.characters ?? []).map((n) => n.trim().toLowerCase())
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
export function scenesOf(script: Script): { text: string; prompt: string; shot?: Shot; impact?: boolean }[] {
  return script.beats.map((b, i) => ({
    text: i === 0 ? `${script.hook} ${b.text}` : b.text,
    prompt: picturePromptOf(script, b),
    shot: b.shot, impact: b.impact,
  }))
}

/** Same seed for every picture of one short, so they share a look. */
const seedOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % 1_000_000
/** Pause between scenes when the voice provider doesn't say how long a clip is. */
const SCENE_GAP_S = 0.15

const EnrichSchema = z.object({ keywords: z.array(z.string()), competitors: z.array(z.string()), pillars: z.array(z.string()) })
const PolicySchema = z.object({ ok: z.boolean(), reason: z.string().optional() })

export async function runPipeline(profile: Profile, p: Providers, opts: RunOptions): Promise<RunResult> {
  const result: RunResult = { topics: [], selected: [], shorts: [], discoverUsd: 0 }
  // Every log line is a progress event: push a fresh snapshot to the UI.
  const o: RunOptions = { ...opts, log: (m) => { opts.log?.(m); opts.onUpdate?.(structuredClone(result)) } }
  const log = o.log!
  const runMeter = new Meter(Infinity)

  log('enrich')
  const ins = await runMeter.call('llm', ESTIMATE.llm, () => p.llm.json({
    task: 'enrich', model: 'fast', schema: EnrichSchema,
    system: 'Expand a channel profile into keywords, competitor channels and content pillars.',
    prompt: JSON.stringify(profile),
  }))
  result.enrich = ins.data
  log('discover')
  const found = await runMeter.call('research', ESTIMATE.research, () => p.research.discover(ins.data.keywords, profile.niche, o.n))
  const topics: Topic[] = found.topics.map((t, i) => ({
    id: `t${i + 1}`, title: t.title, angle: t.angle, hook: t.hook, sources: t.sources,
    score: t.score ?? scoreTopic(t), fingerprint: fingerprint(t.title),
  }))
  result.topics = topics; result.discoverUsd = runMeter.spent; result.research = found.report; result.discoverUsage = runMeter.usage
  log('select')
  const selected = selectTopics(topics, { n: o.n, banned: profile.bannedTopics, recent: o.recentFingerprints })
  result.selected = selected
  if (o.requireAll && selected.length < o.n) {
    result.stoppedKind = 'no_topics'
    result.stopped = `Fewer than ${o.n} topics passed: most ideas were outside your niche, on banned topics or too close to recent shorts.`
    log('stopped'); log('done')
    return result
  }

  const proFrom = selected.length - Math.min(o.pro ?? 0, selected.length)
  for (const [i, t] of selected.entries()) {
    const pro = i >= proFrom
    const stop = await o.beforeShort?.(pro)
    if (stop) { result.stopped = stop; result.stoppedKind = 'credits'; log('stopped'); break }
    await produceShort(profile, t, p, o, result.shorts, pro)
  }
  log('done')
  return result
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
  const short: Short = { id: `short-${topic.id}`, topic, pro: pro && !!p.sceneClips, state: 'queued', attempts: 0, checks: [], aiGenerated: false, costUsd: 0, usage: meter.usage }
  shorts.push(short)

  let script: Script | undefined
  /** One voice clip per scene, with its length and its words timed inside the clip. */
  let voices: { audio: Uint8Array; words: WordTiming[]; durationS: number }[] = []
  let clips: { id: string; bytes: Uint8Array }[] = []
  let aiClips = 0
  let from: RedoStep = 'scripting'
  const seed = seedOf((topic.fingerprint || topic.title) + (o.seedSalt ?? ''))
  /** A redo that keeps the picture description doesn't pay for the same picture twice. */
  const imageCache = new Map<string, Uint8Array>()

  try {
    while (true) {
      if (from === 'scripting') {
        short.state = 'scripting'; log(`${short.id} script`)
        script = (await retry(tries, () => meter.call('llm', ESTIMATE.llm, () => p.llm.json({
          task: 'script', model: 'smart', schema: pro ? ProScriptSchema : ScriptSchema, attempt: short.attempts + 1,
          system: `Write a ${profile.language} vertical short script. Tone: ${profile.tone}. Audience: ${profile.audience}.`,
          prompt: `${topic.title}. Angle: ${topic.angle}. Hook idea: ${topic.hook}${pro ? ` LENGTH OVERRIDE (replaces the beat and word counts above): this short is at most ${PRO_MAX_SECONDS} seconds. Write the hook and exactly 3 or 4 beats, 35 to 50 spoken words in total.` : ''}${o.notes ? `\nChange this compared with the last version: ${o.notes}` : ''}`,
        })))).data
        // Shown to the user as soon as it is written, while the video is still being made.
        short.script = script; log(`${short.id} script ready`)
      }
      if (from === 'scripting' || from === 'voicing') {
        short.state = 'voicing'; log(`${short.id} voice`)
        voices = []
        for (const scene of scenesOf(script!)) {
          const v = await retry(tries, () => meter.call('tts', ESTIMATE.tts, () => p.tts.speak(scene.text, 'default', script!.language)))
          voices.push({ audio: v.audio, words: v.words, durationS: v.durationS ?? (v.words.at(-1)?.endS ?? 0) + SCENE_GAP_S })
        }
      }
      // Scenes play end to end, so each scene's words move by the length of the scenes before it.
      const words: WordTiming[] = []
      let offset = 0
      for (const v of voices) {
        for (const w of v.words) words.push({ word: w.word, startS: +(w.startS + offset).toFixed(3), endS: +(w.endS + offset).toFixed(3) })
        offset += v.durationS
      }
      const voiceBytes = concatBytes(voices.map((v) => v.audio))

      // Visuals always rerun: any earlier redo changes the script or timings they depend on.
      short.state = 'visuals'; log(`${short.id} visuals`)
      clips = []; aiClips = 0
      const used = new Set<string>()
      if (pro && p.sceneClips) {
        const gen = p.sceneClips
        for (const [i, scene] of scenesOf(script!).entries()) {
          let bytes = imageCache.get(`clip:${scene.prompt}:${Math.ceil(voices[i]!.durationS)}`)
          if (!bytes) {
            bytes = (await retry(tries, () => meter.call('video', ESTIMATE.sceneClip, () => gen.generate(scene.prompt, { seconds: voices[i]!.durationS, width: 1080, height: 1920 })))).file
            imageCache.set(`clip:${scene.prompt}:${Math.ceil(voices[i]!.durationS)}`, bytes)
          }
          clips.push({ id: `clip-${i}`, bytes }); aiClips++
        }
      } else if (p.images) {
        const images = p.images
        for (const [i, scene] of scenesOf(script!).entries()) {
          let bytes = imageCache.get(scene.prompt)
          if (!bytes) {
            bytes = (await retry(tries, () => meter.call('image', ESTIMATE.image, () => images.generate(scene.prompt, { seed, width: 1080, height: 1920 })))).file
            imageCache.set(scene.prompt, bytes)
          }
          clips.push({ id: `img-${i}`, bytes }); aiClips++
        }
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
      short.state = 'rendering'; log(`${short.id} render`)
      const scenePlan = scenesOf(script!)
      const useClips = pro && !!p.sceneClips
      const scenes: SceneMedia[] | undefined = useClips || p.images
        ? voices.map((v, i) => ({ audio: v.audio, durationS: v.durationS, words: v.words, [useClips ? 'video' : 'image']: clips[i]!.bytes, shot: scenePlan[i]?.shot, impact: scenePlan[i]?.impact }))
        : undefined
      const out = await retry(tries, () => meter.call('render', ESTIMATE.render, () => p.renderer.render({
        script: script!, voice: voiceBytes, words, clips: clips.map((c) => c.bytes), scenes,
      })))

      short.state = 'checking'; short.attempts++; log(`${short.id} check (attempt ${short.attempts})`)
      const policy = (await meter.call('llm', ESTIMATE.llm, () => p.llm.json({
        task: 'policy', model: 'fast', schema: PolicySchema,
        system: 'Reject medical, financial, legal, political advice, hate and misinformation.', prompt: JSON.stringify(script),
      }))).data
      short.checks = runChecks({
        script: script!, durationS: out.durationS,
        durationLimits: pro && p.sceneClips ? { minS: 10, maxS: PRO_CHECK_MAX_SECONDS } : undefined, firstWordAtS: out.firstWordAtS, clips: clips.map((c) => c.id),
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
    short.state = nextState(short.state, { type: 'retries_used' })
    short.error = e instanceof Error ? e.message : String(e)
  }
  short.costUsd = +meter.spent.toFixed(4)
  return short
}
