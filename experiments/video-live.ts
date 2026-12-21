// Live check of video clips: 2 scenes, real voice, timings, Seedance clips and captions -> data/video-test/final.mp4
// Run: VIDEO_MAX_S=3 npx tsx --env-file=apps/web/.env.local experiments/video-live.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { makeFakeProviders } from '../packages/providers/src'
import { makePollinations, withBasic } from '../backend/video/src'

const out = process.env.OUT || 'data/video-test'
mkdirSync(out, { recursive: true })
const pollinations = makePollinations({ apiKey: process.env.POLLINATIONS_API_KEY! })
const videoPollinations = makePollinations({ apiKey: process.env.POLLINATIONS_API_KEY_2 || process.env.POLLINATIONS_API_KEY! })
const p = withBasic(makeFakeProviders(), { pollinations, videoPollinations })

const scenes = [
  { text: 'A tiny fox found a glowing lantern.', prompt: 'A small orange fox in a dark forest finds a glowing lantern, warm light, slow camera push in' },
  { text: 'It lit the whole forest up.', prompt: 'The glowing lantern lights up the whole night forest, fireflies rising, slow camera pull out' },
]
const t0 = Date.now()
const media = []
let usd = 0
for (const [i, s] of scenes.entries()) {
  const v = await p.tts.speak(s.text, 'default', 'en')
  console.log(`scene ${i + 1} voice ${v.durationS}s`)
  const c = await p.sceneClips!.generate(s.prompt, { seconds: v.durationS!, width: 1080, height: 1920 })
  writeFileSync(`${out}/clip${i + 1}.mp4`, c.file)
  console.log(`scene ${i + 1} clip ${c.file.length} bytes, $${c.usd.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)}s elapsed`)
  usd += v.usd + c.usd
  media.push({ audio: v.audio, durationS: v.durationS!, words: v.words, video: c.file, impact: i === 1 })
}
const script = { hook: 'A tiny fox found a glowing lantern', beats: [], cta: 'c', title: 't', description: '', caption: '', hashtags: [], language: 'en' as const }
const r = await p.renderer.render({ script, voice: new Uint8Array(), words: [], clips: [], scenes: media })
writeFileSync(`${out}/final.mp4`, r.file)
console.log(`final ${r.durationS}s ${r.width}x${r.height} ${r.loudnessLufs} LUFS, about $${usd.toFixed(3)} spent`)
