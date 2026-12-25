// Spike: ElevenLabs preset voices (via Pollinations, paid balance = POLLINATIONS_API_KEY_2) reading the same line as voice-catalog.mjs.
// Run: node --env-file=apps/web/.env.local experiments/voice-eleven.mjs   Output: data/voice-lab-eleven/*.mp3 (git-ignored)
import { mkdirSync, writeFileSync } from 'node:fs'
const BASE = 'https://gen.pollinations.ai', key = process.env.POLLINATIONS_API_KEY_2, MODEL = process.env.MODEL || 'elevenlabs/eleven-v4'
const out = 'data/voice-lab-eleven'; mkdirSync(out, { recursive: true })
const LINES = {
  en: 'The little mouse looked up at the huge lion and said, I am small, but I promise I will help you one day.',
  hi: 'छोटे चूहे ने विशाल शेर की ओर देखा और कहा, मैं छोटा हूँ, लेकिन मैं वादा करता हूँ कि एक दिन मैं तुम्हारी मदद ज़रूर करूँगा।',
}
// ElevenLabs has no child voice: the child is a young female preset plus a delivery cue in the text.
const VOICES = { adult: { voice: 'adam' }, girl: { voice: 'elli' }, child: { voice: 'elli', cue: '[speaking in the high, small voice of a young child] ' } }
const report = []
for (const lang of ['en', 'hi']) for (const [who, v] of Object.entries(VOICES)) {
  const r = await fetch(`${BASE}/v1/audio/speech`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, voice: v.voice, input: (v.cue ?? '') + LINES[lang] }) })
  if (!r.ok) { console.log(lang, who, 'FAILED', r.status, (await r.text()).slice(0, 150)); continue }
  const tokens = Number(r.headers.get('x-usage-completion-audio-tokens')), mp3 = new Uint8Array(await r.arrayBuffer())
  writeFileSync(`${out}/${lang}-${who}.mp3`, mp3)
  const f = new FormData(); f.append('file', new Blob([mp3], { type: 'audio/mpeg' }), 'a.mp3'); f.append('model', 'openai/whisper-large-v3'); if (lang === 'hi') f.append('language', 'hi')
  const w = await fetch(`${BASE}/v1/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.POLLINATIONS_API_KEY}` }, body: f })
  const row = { lang, who, voice: v.voice, tokens, usd: +(tokens * 0.00008).toFixed(5), heard: w.ok ? (await w.json()).text : `ERR ${w.status}` }
  report.push(row); console.log(row)
}
console.log('total usd', report.reduce((a, r) => a + r.usd, 0).toFixed(4))
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2))
