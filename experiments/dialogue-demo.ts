// Live demo: one 10 s Basic and one 10 s Pro short where three characters speak, through the real pipeline
// (real script writer, voices, pictures or clips, captions, render). Only topic discovery is skipped.
// Run: npx tsx --env-file=apps/web/.env.local experiments/dialogue-demo.ts [basic|pro|both]
import { mkdirSync, writeFileSync } from 'node:fs'
import { makeFakeProviders } from '../packages/providers/src'
import { makeGemini, makePollinationsText, withExplore } from '../backend/explore/src'
import { makePollinations, withBasic } from '../backend/video/src'
import { remakeShort } from '../packages/pipeline/src'

const out = process.env.OUT || (process.env.TOPIC === 'tech' ? 'data/style-demo' : 'data/dialogue-demo')
mkdirSync(out, { recursive: true })
const which = process.argv[2] || 'both'

const profile = { name: 'Demo', niche: process.env.TOPIC === 'tech' ? 'Tech (new phones and gadgets)' : 'funny animal stories', audience: process.env.TOPIC === 'tech' ? 'phone owners in India' : 'kids and families', tone: process.env.TOPIC === 'tech' ? 'friendly' : 'funny, playful', language: 'en' as const, bannedTopics: [] as string[] }
const TECH = {
  id: 't2', title: 'Why your phone battery dies faster in summer',
  angle: 'Heat wears out a phone battery, so keep the phone out of the sun and a hot car in summer.',
  hook: 'Your phone is not broken, it is hot', sources: [], kind: 'explainer' as const, score: 1, fingerprint: 'phone battery summer',
}
const topic = process.env.TOPIC === 'tech' ? TECH : {
  id: 't1', title: 'Who ate the last mango?',
  angle: 'A lion, a mouse and a crow argue in quick one-line exchanges about who ate the last mango. Each blames another. The punchline: the lion has mango juice on his chin.',
  hook: 'Who ate the last mango?', sources: [], kind: 'meme' as const, score: 1, fingerprint: 'who ate the last mango',
}

const text = process.env.POLLINATIONS_API_KEY
  ? makePollinationsText({ apiKey: process.env.POLLINATIONS_API_KEY, model: process.env.TEXT_MODEL || undefined })
  : makeGemini({ apiKey: process.env.GEMINI_API_KEY! })
const pollinations = makePollinations({ apiKey: process.env.POLLINATIONS_API_KEY! })
const videoPollinations = makePollinations({ apiKey: process.env.POLLINATIONS_API_KEY_2 || process.env.POLLINATIONS_API_KEY! })

async function make(kind: 'basic' | 'pro') {
  const files: Record<string, Uint8Array> = {}
  let base = makeFakeProviders()
  base = { ...base, storage: { async put(k: string, b: Uint8Array) { files[k] = b } } } as typeof base
  const explored = withExplore(base, {
    profile: { niche: profile.niche, audience: profile.audience, tone: profile.tone, language: 'en', keywords: [], bannedTopics: [] },
    gemini: text, source: { search: async () => [] }, trends: async () => [], ownChannelId: '', done: [], log: (m) => console.log(`[${kind}] ${m}`),
  })
  const p = withBasic(explored, { pollinations, videoPollinations, premiumVoice: true })
  const t0 = Date.now()
  const short = await remakeShort(profile, { ...topic, id: `${topic.id}-${kind}` }, p, {
    capUsdPerShort: 2, recentFingerprints: [], pro: kind === 'pro' ? 1 : 0, lengthS: Number(process.env.LENGTH_S) || 10, log: (m) => console.log(`[${kind}] ${m}`),
  })
  const file = Object.values(files).at(-1)
  if (file) writeFileSync(`${out}/${kind}.mp4`, file)
  writeFileSync(`${out}/${kind}.json`, JSON.stringify({ state: short.state, error: short.error, durationS: short.durationS, costUsd: short.costUsd, checks: short.checks, script: short.script, usage: short.usage }, null, 2))
  const speakers = short.script?.beats.map((b, i) => (i === 0 && !['dialogue', 'mixed'].includes(short.script!.delivery ?? '') ? 'narrator' : b.speaker || 'narrator'))
  console.log(`[${kind}] ${short.state} ${short.durationS}s $${short.costUsd.toFixed(3)} delivery=${short.script?.delivery} speakers=${JSON.stringify(speakers)} ${((Date.now() - t0) / 1000).toFixed(0)}s${short.error ? ' ERROR ' + short.error : ''}`)
  for (const c of short.checks.filter((c) => c.level !== 'pass')) console.log(`[${kind}] check ${c.level}: ${c.check} ${c.detail}`)
}

if (which !== 'pro') await make('basic')
if (which !== 'basic') await make('pro')
