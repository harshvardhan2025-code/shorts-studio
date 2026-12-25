// Spike: can ONE clone model (zyphra/zonos3-mini + reference_audio) give a child, a girl and an adult voice from the same line?
// Run: node --env-file=apps/web/.env.local experiments/voice-catalog.mjs   (add HI=1 for the Hindi version, output in data/voice-lab-hi)
// (older form) node --env-file=apps/web/.env.local experiments/voice-catalog.mjs
// Output (git-ignored): data/voice-lab/*.wav and report.json. Keys are never printed.
import { mkdirSync, writeFileSync } from 'node:fs'
const BASE = 'https://gen.pollinations.ai', MEDIA = 'https://media.pollinations.ai'
const k1 = process.env.POLLINATIONS_API_KEY, k2 = process.env.POLLINATIONS_API_KEY_2 || k1
const HI = process.env.HI === '1'
const out = HI ? 'data/voice-lab-hi' : 'data/voice-lab'; mkdirSync(out, { recursive: true })
const LINE = HI ? 'छोटे चूहे ने विशाल शेर की ओर देखा और कहा, मैं छोटा हूँ, लेकिन मैं वादा करता हूँ कि एक दिन मैं तुम्हारी मदद ज़रूर करूँगा।' : 'The little mouse looked up at the huge lion and said, I am small, but I promise I will help you one day.'
const REF_TEXT = HI ? 'बहुत समय पहले, एक बड़े हरे जंगल में एक नन्हा बहादुर जानवर रहता था, जिसे अपने सभी दोस्तों को कहानियाँ सुनाना बहुत पसंद था।' : 'Once upon a time, in a big green forest, there lived a very brave little animal who loved to tell stories to all her friends.'

async function speech(key, body) {
  const r = await fetch(`${BASE}/v1/audio/speech`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ response_format: body.model.startsWith('qwen') ? 'wav' : 'pcm', ...body }), signal: AbortSignal.timeout(180000) })
  if (!r.ok) throw new Error(`${body.model} ${r.status} ${(await r.text()).slice(0, 200)}`)
  const b = new Uint8Array(await r.arrayBuffer())
  return body.model.startsWith('qwen') ? b : wrapPcm(b)
}
/** Raw 24 kHz 16-bit mono PCM -> wav (MAI and Zonos only return mp3 or pcm). */
function wrapPcm(pcm) {
  const h = new DataView(new ArrayBuffer(44)), w = (o, t) => [...t].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true)
  h.setUint32(24, 24000, true); h.setUint32(28, 48000, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, pcm.length, true)
  const o = new Uint8Array(44 + pcm.length); o.set(new Uint8Array(h.buffer)); o.set(pcm, 44); return o
}
async function whisper(bytes) {
  const f = new FormData(); f.append('file', new Blob([bytes], { type: 'audio/wav' }), 'a.wav'); f.append('model', 'openai/whisper-large-v3'); if (HI) f.append('language', 'hi')
  const r = await fetch(`${BASE}/v1/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${k1}` }, body: f })
  return r.ok ? (await r.json()).text : `ERR ${r.status}`
}
/** Median pitch (Hz) of voiced frames, by autocorrelation, from a 16-bit PCM wav. */
function pitch(wav) {
  const dv = new DataView(wav.buffer, wav.byteOffset); let p = 12, rate = 24000, ch = 1, data
  while (p < wav.length - 8) { const id = String.fromCharCode(...wav.slice(p, p + 4)), n = dv.getUint32(p + 4, true)
    if (id === 'fmt ') { ch = dv.getUint16(p + 10, true); rate = dv.getUint32(p + 12, true) }
    if (id === 'data') { data = new Int16Array(wav.buffer.slice(wav.byteOffset + p + 8, wav.byteOffset + p + 8 + Math.min(n, wav.length - p - 8 & ~1))); break }
    p += 8 + n + (n & 1) }
  const x = Float32Array.from(data.filter((_, i) => i % ch === 0), (v) => v / 32768)
  const W = Math.round(rate * 0.04), H = Math.round(rate * 0.02), lo = Math.round(rate / 500), hi = Math.round(rate / 70), f0s = []
  for (let s = 0; s + W + hi < x.length; s += H) {
    let e = 0; for (let i = 0; i < W; i++) e += x[s + i] ** 2
    if (e / W < 1e-4) continue
    let best = 0, bl = 0
    for (let l = lo; l <= hi; l++) { let c = 0; for (let i = 0; i < W; i += 2) c += x[s + i] * x[s + i + l]; if (c > best) { best = c; bl = l } }
    if (bl && best / e > 0.5 * (W / 2) / W * 2 * 0.5) f0s.push(rate / bl)
  }
  f0s.sort((a, b) => a - b); return { hz: Math.round(f0s[f0s.length >> 1] ?? 0), voicedFrames: f0s.length, seconds: +(x.length / ch / rate).toFixed(1) }
}

// 1. Reference clips. Adult = a free preset voice; girl and child = describable voices (paid balance).
const refs = {
  adult: () => speech(k1, { model: 'microsoft/mai-voice-2.1', voice: HI ? 'hi-IN-Arjun' : 'en-US-Jasper', input: REF_TEXT }),
  girl: () => speech(k2, { model: 'qwen/qwen-audio-3.0-tts-flash', voice: 'longanhuan_v3.6', input: REF_TEXT, instructions: 'The voice of a cheerful 9 year old girl, high pitched, clear and bright.' }),
  child: () => speech(k2, { model: 'qwen/qwen-audio-3.0-tts-flash', voice: 'longpaopao_v3.6', input: REF_TEXT, instructions: 'The voice of a small 6 year old child, very high pitched, playful.' }),
}
const report = {}
for (const [name, make] of Object.entries(refs)) {
  try {
    const wav = await make(); writeFileSync(`${out}/ref-${name}.wav`, wav)
    report[name] = { ref: pitch(wav) }; console.log(name, 'reference', report[name].ref)
  } catch (e) { report[name] = { error: String(e.message) }; console.log(name, 'reference FAILED', e.message) }
}

// 2. Same line, same clone model, one reference each.
for (const [name, r] of Object.entries(report)) {
  if (r.error) continue
  let id
  try {
    const wav = new Uint8Array(await (await import('node:fs/promises')).readFile(`${out}/ref-${name}.wav`))
    const up = await fetch(`${MEDIA}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${k1}`, 'Content-Type': 'audio/wav' }, body: wav })
    if (!up.ok) throw new Error(`upload ${up.status}`)
    const u = await up.json(); id = u.id
    const t0 = Date.now()
    const clone = await speech(k1, { model: 'zyphra/zonos3-mini', voice: 'alloy', input: LINE, reference_audio: u.url })
    writeFileSync(`${out}/clone-${name}.wav`, clone)
    r.clone = { ...pitch(clone), latencyS: Math.round((Date.now() - t0) / 1000), heard: await whisper(clone) }
    console.log(name, 'clone', r.clone)
  } catch (e) { r.cloneError = String(e.message); console.log(name, 'clone FAILED', e.message) }
  finally { if (id) await fetch(`${MEDIA}/media/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${k1}` } }).catch(() => {}) }
}
// Baseline: the same line with no reference (the default Alloy voice), to see the clone really moves the voice.
try { const b = await speech(k1, { model: 'zyphra/zonos3-mini', voice: 'alloy', input: LINE }); writeFileSync(`${out}/baseline-alloy.wav`, b); report.baseline = pitch(b); console.log('baseline', report.baseline) } catch (e) { console.log('baseline FAILED', e.message) }
writeFileSync(`${out}/report.json`, JSON.stringify({ LINE, report }, null, 2))
