// Spike: does a lip-sync model sync our character voice onto a Seedance clip? Two scenes (lion, crow) from the demo script.
// Cost: 2 clips of about 3 s ($0.021/s) + lip-sync ($0.025/s) + voices. About $0.30.
// Run: npx tsx --env-file=apps/web/.env.local experiments/lipsync-spike.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { makeFakeProviders } from '../packages/providers/src'
import { makePollinations, withBasic } from '../backend/video/src'
import { picturePromptOf, voiceOf } from '../packages/pipeline/src'

const out = process.env.OUT || 'data/dialogue-demo'
mkdirSync(out, { recursive: true })
const key = process.env.POLLINATIONS_API_KEY_2 || process.env.POLLINATIONS_API_KEY!
const pollinations = makePollinations({ apiKey: process.env.POLLINATIONS_API_KEY! })
const videoPollinations = makePollinations({ apiKey: key })
const p = withBasic(makeFakeProviders(), { pollinations, videoPollinations, premiumVoice: true })
const script = JSON.parse(readFileSync(`${out}/pro.json`, 'utf8')).script
const wanted = (process.argv[2] || 'Leo Lion,Coco Crow').split(',')
let usd = 0

for (const name of wanted) {
  const beat = script.beats.find((b: { speaker?: string }) => b.speaker === name)
  if (!beat) { console.log(`no beat for ${name}`); continue }
  const tag = name.split(' ')[1]!.toLowerCase()
  const who = voiceOf(script, name)
  const v = await p.tts.speak(beat.text, who.id, 'en', who.voice)
  const clip = await p.sceneClips!.generate(picturePromptOf(script, beat), { seconds: v.durationS!, width: 1080, height: 1920 })
  usd += v.usd + clip.usd
  writeFileSync(`${out}/lipsync-${tag}-before.mp4`, clip.file)
  writeFileSync(`${out}/lipsync-${tag}-voice.wav`, v.audio)
  console.log(`${name}: "${beat.text}" voice ${v.durationS}s, clip $${clip.usd.toFixed(3)}`)

  const vid = await videoPollinations.uploadReference(clip.file, 'video/mp4')
  const aud = await videoPollinations.uploadReference(v.audio, 'audio/wav')
  try {
    const q = new URLSearchParams({ model: 'prunaai/p-video-2-pro-lipsync', reference_videos: vid.url, reference_audios: aud.url })
    const t0 = Date.now()
    const res = await fetch(`https://gen.pollinations.ai/video/lip-sync?${q}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(600000) })
    if (!res.ok) { console.log(`${name}: lip-sync failed ${res.status} ${(await res.text()).slice(0, 300)}`); continue }
    const buf = new Uint8Array(await res.arrayBuffer())
    writeFileSync(`${out}/lipsync-${tag}-after.mp4`, buf)
    const sec = v.durationS! * 0.025
    usd += sec
    console.log(`${name}: lip-synced ${buf.length} bytes in ${((Date.now() - t0) / 1000).toFixed(0)}s, about $${sec.toFixed(3)}`)
  } finally { await videoPollinations.deleteUpload(vid.id); await videoPollinations.deleteUpload(aud.id) }
}
console.log(`about $${usd.toFixed(3)} spent`)
