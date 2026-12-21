// Spike: does a character image keep the same character across scenes?
// character image (flux) -> per-scene keyframe (image-edit model, character as reference) -> 2 s Seedance clip from that keyframe.
// Run: npx tsx --env-file=apps/web/.env.local experiments/reference-spike.ts
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = 'https://gen.pollinations.ai'
const out = 'data/ref-test'
mkdirSync(out, { recursive: true })
const key1 = process.env.POLLINATIONS_API_KEY!
const key2 = process.env.POLLINATIONS_API_KEY_2 || key1
const EDIT_MODEL = process.env.EDIT_MODEL || 'black-forest-labs/flux.2-klein-4b'

/** GET a generated file; returns its bytes and the public stored-file URL from the Link header (rel="enclosure"). */
async function get(path: string, q: Record<string, string>, key: string, ms = 300000) {
  const url = `${BASE}${path}?${new URLSearchParams(q)}`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(ms) })
  if (!res.ok) throw new Error(`${path} ${res.status} ${(await res.text()).slice(0, 300)}`)
  const link = res.headers.get('link') ?? ''
  const media = /<([^>]+)>;\s*rel="enclosure"/.exec(link)?.[1]
  return { bytes: new Uint8Array(await res.arrayBuffer()), media, type: res.headers.get('content-type') }
}

const look = 'a small orange fox cub with big ears, a white chest and a blue scarf'
const style = 'warm storybook illustration, soft cinematic light, vertical 9:16, no text'

console.log('1. character image')
const ch = await get(`/image/${encodeURIComponent(`Character sheet: ${look}, full body, plain light background, ${style}`)}`,
  { model: 'black-forest-labs/flux.1-schnell', width: '1080', height: '1920', seed: '7', nologo: 'true' }, key1)
writeFileSync(`${out}/character.jpg`, ch.bytes)
console.log('   media url:', ch.media ?? 'NONE (no Link header)')
if (!ch.media) process.exit(1)

const scenes = [
  'The same fox cub finds a glowing lantern in a dark forest at night',
  'The same fox cub sits on a grassy hill at sunrise, looking at the sun',
]
for (const [i, s] of scenes.entries()) {
  console.log(`2.${i + 1} keyframe (${EDIT_MODEL})`)
  const kf = await get(`/image/${encodeURIComponent(`${s}. Keep the exact same character as the reference image. ${style}`)}`,
    { model: EDIT_MODEL, image: ch.media, width: '1080', height: '1920', seed: String(i + 1), nologo: 'true' }, key1)
  writeFileSync(`${out}/keyframe${i + 1}.jpg`, kf.bytes)
  console.log('   keyframe url:', kf.media ?? 'NONE', kf.type)
  if (!kf.media) continue
  console.log(`3.${i + 1} clip from the keyframe (2 s, about $0.042)`)
  const clip = await get(`/video/${encodeURIComponent(`${s}, slow gentle camera move`)}`,
    { model: 'bytedance/seedance-1-pro-fast', duration: '2', aspectRatio: '9:16', audio: 'false', image: kf.media }, key2, 600000)
  writeFileSync(`${out}/clip${i + 1}.mp4`, clip.bytes)
  console.log('   clip bytes:', clip.bytes.length)
}
