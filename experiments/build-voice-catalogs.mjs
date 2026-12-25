// Builds the two voice catalogs' raw material.
//  base:    reference clips (wav, mp3 conversion is a separate step) in data/voice-build/base/<lang>/<id>.wav + pitch report
//  premium: every ElevenLabs preset voice Pollinations offers, with its measured median pitch -> data/voice-build/premium.json
// Run: node --env-file=apps/web/.env.local experiments/build-voice-catalogs.mjs [base|premium]
import { mkdirSync, writeFileSync } from 'node:fs'
const B = 'https://gen.pollinations.ai', k1 = process.env.POLLINATIONS_API_KEY, k2 = process.env.POLLINATIONS_API_KEY_2 || k1
const out = 'data/voice-build'; mkdirSync(out, { recursive: true })
const post = async (key, body) => { const r = await fetch(`${B}/v1/audio/speech`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error(`${body.model} ${r.status} ${(await r.text()).slice(0, 160)}`); return new Uint8Array(await r.arrayBuffer()) }
const wrap = (pcm) => { const h = new DataView(new ArrayBuffer(44)), w = (o, t) => [...t].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, 24000, true); h.setUint32(28, 48000, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, pcm.length, true); const o = new Uint8Array(44 + pcm.length); o.set(new Uint8Array(h.buffer)); o.set(pcm, 44); return o }
function pitch(wav) {
  const dv = new DataView(wav.buffer, wav.byteOffset); let p = 12, rate = 24000, ch = 1, data
  while (p < wav.length - 8) { const id = String.fromCharCode(...wav.slice(p, p + 4)), n = dv.getUint32(p + 4, true); if (id === 'fmt ') { ch = dv.getUint16(p + 10, true); rate = dv.getUint32(p + 12, true) } if (id === 'data') { data = new Int16Array(wav.buffer.slice(wav.byteOffset + p + 8, wav.byteOffset + p + 8 + (Math.min(n, wav.length - p - 8) & ~1))); break } p += 8 + n + (n & 1) }
  const x = Float32Array.from(data.filter((_, i) => i % ch === 0), (v) => v / 32768), W = Math.round(rate * 0.04), H = Math.round(rate * 0.02), lo = Math.round(rate / 500), hi = Math.round(rate / 70), f = []
  for (let s = 0; s + W + hi < x.length; s += H) { let e = 0; for (let i = 0; i < W; i++) e += x[s + i] ** 2; if (e / W < 1e-4) continue; let best = 0, bl = 0; for (let l = lo; l <= hi; l++) { let c = 0; for (let i = 0; i < W; i += 2) c += x[s + i] * x[s + i + l]; if (c > best) { best = c; bl = l } } if (bl && best / e > 0.25 * W / 2 / (W / 2)) f.push(rate / bl) }
  f.sort((a, b) => a - b); return { hz: Math.round(f[f.length >> 1] ?? 0), seconds: +(x.length / ch / rate).toFixed(1) }
}
const REF = { en: 'Once upon a time, in a big green forest, there lived a very brave little animal who loved to tell stories to all her friends.', hi: 'बहुत समय पहले, एक बड़े हरे जंगल में एक नन्हा बहादुर जानवर रहता था, जिसे अपने सभी दोस्तों को कहानियाँ सुनाना बहुत पसंद था।' }
// id, who made it, and what to ask for. mai = free preset; qwen = described voice (paid balance).
export const BASE = [
  { id: 'man-adult', mai: { en: 'en-US-Jasper', hi: 'hi-IN-Arjun' } },
  { id: 'woman-adult', mai: { en: 'en-US-Olivia', hi: 'hi-IN-Kavya' } },
  { id: 'man-deep', qwen: 'loongjohn', ask: 'A very deep, gruff, powerful grown man, slow and heavy, like a lion king.' },
  { id: 'man-elder', qwen: 'loongjohn', ask: 'An old grandfather, a little shaky, warm and slow.' },
  { id: 'woman-elder', qwen: 'loongmary', ask: 'An old grandmother, warm, gentle and slow.' },
  { id: 'young-man', qwen: 'longchuanshu_v3.6', ask: 'A young man in his twenties, energetic and friendly.' },
  { id: 'young-woman', qwen: 'longanhuan_v3.6', ask: 'A young woman in her twenties, bright and friendly.' },
  { id: 'girl', qwen: 'longanhuan_v3.6', ask: 'The voice of a cheerful 9 year old girl, high pitched, clear and bright.' },
  { id: 'boy', qwen: 'longpaopao_v3.6', ask: 'The voice of a playful 8 year old boy, energetic.' },
  { id: 'tiny-child', qwen: 'longpaopao_v3.6', ask: 'The voice of a small 6 year old child, very high pitched, playful.' },
]
const which = process.argv[2] ?? 'all'
if (which !== 'premium') {
  const report = {}
  for (const lang of ['en', 'hi']) { mkdirSync(`${out}/base/${lang}`, { recursive: true })
    for (const e of BASE) try {
      const wav = e.mai ? wrap(await post(k1, { model: 'microsoft/mai-voice-2.1', voice: e.mai[lang], input: REF[lang], response_format: 'pcm' }))
        : await post(k2, { model: 'qwen/qwen-audio-3.0-tts-flash', voice: e.qwen, input: REF[lang], instructions: e.ask, response_format: 'wav' })
      writeFileSync(`${out}/base/${lang}/${e.id}.wav`, wav); report[`${lang}/${e.id}`] = pitch(wav); console.log(lang, e.id, report[`${lang}/${e.id}`])
    } catch (x) { console.log(lang, e.id, 'FAILED', x.message) } }
  writeFileSync(`${out}/base-report.json`, JSON.stringify(report, null, 2))
}
if (which !== 'base') {
  const models = await (await fetch(`${B}/audio/models`)).json()
  const voices = models.find((m) => m.name === 'elevenlabs/eleven-v4').voices
  const generic = new Set(['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer', 'ash', 'ballad', 'coral', 'sage', 'verse'])
  const list = []
  for (const v of voices.filter((v) => !generic.has(v))) try {
    const wav = await post(k2, { model: 'elevenlabs/eleven-v4-turbo', voice: v, input: 'Once upon a time, in a big green forest, there lived a very brave little animal.', response_format: 'wav' })
    list.push({ voice: v, ...pitch(wav) }); console.log(list.at(-1))
  } catch (x) { console.log(v, 'FAILED', x.message) }
  writeFileSync(`${out}/premium.json`, JSON.stringify(list, null, 2))
}
