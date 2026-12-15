import { z } from 'zod'
import {
  ScriptSchema, scoreTopic, fingerprint, selectTopics, runChecks, hasFailure, redoStepFor, nextState, isAiGenerated,
  BudgetError, type Script, type ShortState, type Topic, type CheckResult, type RedoStep,
} from '@shorts/core'
import { Meter, ESTIMATE, type Providers, type WordTiming } from '@shorts/providers'

export interface Profile {
  name: string; niche: string; audience: string; tone: string; language: 'en' | 'hi'; bannedTopics: string[]
}
export interface Short {
  id: string; topic: Topic; state: ShortState; attempts: number; script?: Script; durationS?: number
  checks: CheckResult[]; aiGenerated: boolean; videoKey?: string; costUsd: number; error?: string
}
export interface RunOptions { n: number; capUsdPerShort: number; recentFingerprints: string[]; retries?: number; log?: (m: string) => void; onUpdate?: (r: RunResult) => void }
export interface Enrichment { keywords: string[]; competitors: string[]; pillars: string[] }
export interface RunResult { enrich?: Enrichment; topics: Topic[]; selected: Topic[]; shorts: Short[]; discoverUsd: number }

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
    score: scoreTopic(t), fingerprint: fingerprint(t.title),
  }))
  result.topics = topics; result.discoverUsd = runMeter.spent
  log('select')
  const selected = selectTopics(topics, { n: o.n, banned: profile.bannedTopics, recent: o.recentFingerprints })
  result.selected = selected

  for (const t of selected) await produceShort(profile, t, p, o, result.shorts)
  log('done')
  return result
}

async function retry<T>(n: number, fn: () => Promise<T>): Promise<T> {
  let last: unknown
  for (let i = 0; i < n; i++) {
    try { return await fn() } catch (e) { if (e instanceof BudgetError) throw e; last = e }
  }
  throw last
}

async function produceShort(profile: Profile, topic: Topic, p: Providers, o: RunOptions, shorts: Short[]): Promise<Short> {
  const log = o.log ?? (() => {})
  const meter = new Meter(o.capUsdPerShort)
  const tries = o.retries ?? 3
  const short: Short = { id: `short-${topic.id}`, topic, state: 'queued', attempts: 0, checks: [], aiGenerated: false, costUsd: 0 }
  shorts.push(short)

  let script: Script | undefined
  let voice: { audio: Uint8Array; words: WordTiming[] } | undefined
  let clips: { id: string; bytes: Uint8Array }[] = []
  let aiClips = 0
  let from: RedoStep = 'scripting'

  try {
    while (true) {
      if (from === 'scripting') {
        short.state = 'scripting'; log(`${short.id} script`)
        script = (await retry(tries, () => meter.call('llm', ESTIMATE.llm, () => p.llm.json({
          task: 'script', model: 'smart', schema: ScriptSchema, attempt: short.attempts + 1,
          system: `Write a ${profile.language} vertical short script. Tone: ${profile.tone}. Audience: ${profile.audience}.`,
          prompt: `${topic.title}. Angle: ${topic.angle}. Hook idea: ${topic.hook}`,
        })))).data
      }
      if (from === 'scripting' || from === 'voicing') {
        short.state = 'voicing'; log(`${short.id} voice`)
        const text = [script!.hook, ...script!.beats.map((b) => b.text)].join(' ')
        voice = await retry(tries, () => meter.call('tts', ESTIMATE.tts, () => p.tts.speak(text, 'default', script!.language)))
      }
      // Visuals always rerun: any earlier redo changes the script or timings they depend on.
      short.state = 'visuals'; log(`${short.id} visuals`)
      clips = []; aiClips = 0
      const used = new Set<string>()
      for (const b of script!.beats) {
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
      const out = await retry(tries, () => meter.call('render', ESTIMATE.render, () => p.renderer.render({
        script: script!, voice: voice!.audio, words: voice!.words, clips: clips.map((c) => c.bytes),
      })))

      short.state = 'checking'; short.attempts++; log(`${short.id} check (attempt ${short.attempts})`)
      const policy = (await meter.call('llm', ESTIMATE.llm, () => p.llm.json({
        task: 'policy', model: 'fast', schema: PolicySchema,
        system: 'Reject medical, financial, legal, political advice, hate and misinformation.', prompt: JSON.stringify(script),
      }))).data
      short.checks = runChecks({
        script: script!, durationS: out.durationS, firstWordAtS: out.firstWordAtS, clips: clips.map((c) => c.id),
        topicFingerprint: topic.fingerprint, recentFingerprints: o.recentFingerprints, policy,
      })
      short.script = script; short.durationS = out.durationS
      short.aiGenerated = isAiGenerated({ aiClips, aiVoice: true })

      if (!hasFailure(short.checks)) {
        short.state = nextState('checking', { type: 'checks_pass' }, short.attempts)
        short.videoKey = `${short.id}-v${short.attempts}.mp4`
        await p.storage.put(short.videoKey, out.file)
        break
      }
      const redo = redoStepFor(short.checks)
      short.state = nextState('checking', { type: 'checks_fail', redo }, short.attempts)
      if (short.state === 'needs_attention') break
      from = redo
    }
  } catch (e) {
    short.state = nextState(short.state, { type: 'retries_used' })
    short.error = e instanceof Error ? e.message : String(e)
  }
  short.costUsd = +meter.spent.toFixed(4)
  return short
}
