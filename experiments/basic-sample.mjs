// Throwaway spike: makes one ~10s Basic short from a hard-coded Hindi script,
// following docs/superpowers/specs/2026-12-17-basic-video-and-credits-design.md.
// Voice + images + word timings from Pollinations (Quest credit), assembly with ffmpeg.
//
//   node experiments/basic-sample.mjs
//   VOICE_MODEL=microsoft/mai-voice-2.1-flash node experiments/basic-sample.mjs
//   REUSE=1 node experiments/basic-sample.mjs   (keep existing voice/image files, redo the rest)
//
// Output: data/samples/basic-sample/ (git-ignored): final.mp4 plus every step's files and run.json.
// The committed reference copy is docs/samples/basic-short/.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'data', 'samples', 'basic-sample');
const BASE = 'https://gen.pollinations.ai';
const KEY = readFileSync(join(ROOT, 'apps/web/.env.local'), 'utf8').match(/^POLLINATIONS_API_KEY=(.+)$/m)?.[1]?.trim();
if (!KEY) throw new Error('POLLINATIONS_API_KEY missing in apps/web/.env.local');

const VOICE_MODEL = process.env.VOICE_MODEL || 'microsoft/mai-voice-2.1';
const VOICE = process.env.VOICE || 'hi-IN-Arjun';
const IMAGE_MODEL = 'black-forest-labs/flux.1-schnell';
const WHISPER = 'openai/whisper-large-v3';
const SEED = 7;
const STYLE = 'warm storybook illustration, soft cinematic light, rich colours, vertical 9:16 composition, no text';
const W = 1080, H = 1920, FPS = 30;

// Price table (USD), Quest-credit models, checked 17 Dec 2026.
const PRICE = { 'microsoft/mai-voice-2.1': 0.0000165, 'microsoft/mai-voice-2.1-flash': 0.00001125, image: 0.002, whisperPerSec: 0.0000453 };

// Assumed sample script: hook + 2 scenes, ~10s.
const SCENES = [
  { text: 'जंगल का राजा शेर, गहरी नींद में सो रहा था।', image: 'a majestic lion sleeping under a huge banyan tree in a lush jungle at morning' },
  { text: 'तभी एक नन्हा चूहा, उसकी पीठ पर दौड़ने लगा।', image: 'a tiny brown mouse running playfully across the back of a sleeping lion in the jungle' },
  { text: 'शेर की आँख खुली, और चूहा डर से काँप गया!', image: 'a lion opening its eyes and looking at a tiny frightened mouse trembling in front of it, jungle' },
];

const auth = { Authorization: `Bearer ${KEY}` };
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd: OUT, stdio: ['ignore', 'ignore', 'inherit'] });
const duration = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { cwd: OUT }).toString());

async function ok(res, what) {
  if (!res.ok) throw new Error(`${what} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res;
}

const REUSE = process.env.REUSE === '1';
const reuse = (f) => REUSE && existsSync(join(OUT, f));

async function voice(i, text) {
  if (reuse(`voice${i}.wav`)) return duration(`voice${i}.wav`);
  const res = await ok(await fetch(`${BASE}/v1/audio/speech`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: VOICE_MODEL, voice: VOICE, input: text }),
  }), `voice ${i}`);
  writeFileSync(join(OUT, `voice${i}.mp3`), Buffer.from(await res.arrayBuffer()));
  // Shorten any pause over 0.3s to 0.2s, trim the start, add 0.15s breathing room at the end.
  ff(['-i', `voice${i}.mp3`, '-af',
    'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.3:stop_threshold=-45dB:stop_silence=0.2,apad=pad_dur=0.15',
    '-ar', '44100', '-ac', '1', `voice${i}.wav`]);
  return duration(`voice${i}.wav`);
}

async function image(i, prompt) {
  if (reuse(`image${i}.jpg`)) return;
  const url = `${BASE}/image/${encodeURIComponent(`${prompt}, ${STYLE}`)}?model=${IMAGE_MODEL}&width=${W}&height=${H}&seed=${SEED}&nologo=true`;
  const res = await ok(await fetch(url, { headers: auth }), `image ${i}`);
  writeFileSync(join(OUT, `image${i}.jpg`), Buffer.from(await res.arrayBuffer()));
}

async function wordTimes(i) {
  const form = new FormData();
  form.append('model', WHISPER);
  form.append('language', 'hi');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('file', new Blob([readFileSync(join(OUT, `voice${i}.wav`))], { type: 'audio/wav' }), `voice${i}.wav`);
  const res = await ok(await fetch(`${BASE}/v1/audio/transcriptions`, { method: 'POST', headers: auth, body: form }), `timings ${i}`);
  const j = await res.json();
  return { words: (j.words ?? []).filter((w) => /[\p{L}\p{N}]/u.test(w.word)), seconds: j.usage?.seconds ?? 0 };
}

// Show the script's own words (Whisper may spell them differently), timed by Whisper.
// If the word counts differ or Whisper heard nothing, spread the words over the clip by length.
function alignWords(text, heard, dur) {
  const words = text.split(/\s+/).filter(Boolean);
  if (heard.length === words.length) return { words: words.map((w, k) => ({ w, s: heard[k].start, e: heard[k].end })), how: 'whisper' };
  const start = heard[0]?.start ?? 0.05, end = heard.at(-1)?.end ?? dur - 0.15;
  const total = words.reduce((n, w) => n + w.length, 0);
  let t = start;
  return { words: words.map((w) => { const d = ((end - start) * w.length) / total; const r = { w, s: t, e: t + d }; t += d; return r; }), how: 'estimated' };
}

const assTime = (t) => {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, s = Math.floor(cs / 100) % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};

function captions(timed) {
  const lines = [];
  for (const words of timed) {
    for (let g = 0; g < words.length; g += 4) {
      const group = words.slice(g, g + 4);
      group.forEach((cur, k) => {
        const end = k < group.length - 1 ? group[k + 1].s : cur.e;
        const txt = group.map((x) => (x === cur ? `{\\c&H00FFFF&}${x.w}{\\c&HFFFFFF&}` : x.w)).join(' ');
        lines.push(`Dialogue: 0,${assTime(cur.s)},${assTime(end)},Cap,,0,0,0,,${txt}`);
      });
    }
  }
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Nirmala UI,84,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,2,2,60,60,520,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`;
}

mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
console.log(`Voice ${VOICE_MODEL} (${VOICE}), images ${IMAGE_MODEL}`);

const [durs] = await Promise.all([
  Promise.all(SCENES.map((s, i) => voice(i, s.text))),
  Promise.all(SCENES.map((s, i) => image(i, s.image))),
]);
const heard = await Promise.all(SCENES.map((_, i) => wordTimes(i)));

let offset = 0;
const sceneLog = [];
const timed = SCENES.map((s, i) => {
  const a = alignWords(s.text, heard[i].words, durs[i]);
  console.log(`Scene ${i + 1}: ${durs[i].toFixed(2)}s, caption timing ${a.how} (${heard[i].words.length} words heard / ${a.words.length} in script)`);
  const shifted = a.words.map((w) => ({ ...w, s: w.s + offset, e: w.e + offset }));
  const r2 = (n) => Math.round(n * 100) / 100;
  sceneLog.push({
    scene: i + 1, text: s.text, imagePrompt: `${s.image}, ${STYLE}`,
    startsAt: r2(offset), seconds: r2(durs[i]), captionTiming: a.how,
    whisperHeard: heard[i].words.map((w) => ({ word: w.word.trim(), start: w.start, end: w.end })),
    captionWords: shifted.map((w) => ({ word: w.w, start: r2(w.s), end: r2(w.e) })),
  });
  offset += durs[i];
  return shifted;
});
writeFileSync(join(OUT, 'captions.ass'), captions(timed));

// One clip per scene: the image held for exactly its voice clip's length, slow zoom in or out.
SCENES.forEach((_, i) => {
  const n = Math.ceil(durs[i] * FPS);
  const z = i % 2 === 0 ? `1+0.12*on/${n}` : `1.12-0.12*on/${n}`;
  ff(['-loop', '1', '-i', `image${i}.jpg`, '-i', `voice${i}.wav`,
    '-vf', `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${n}:s=${W}x${H}:fps=${FPS},format=yuv420p`,
    '-frames:v', String(n), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'pcm_s16le', '-shortest', `scene${i}.mkv`]);
});

// Join the scenes and burn in the captions.
const inputs = SCENES.flatMap((_, i) => ['-i', `scene${i}.mkv`]);
const pads = SCENES.map((_, i) => `[${i}:v][${i}:a]`).join('');
ff([...inputs, '-filter_complex', `${pads}concat=n=${SCENES.length}:v=1:a=1[v][a];[v]ass=captions.ass[vo]`,
  '-map', '[vo]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
  '-movflags', '+faststart', 'final.mp4']);
ff(['-ss', '1', '-i', 'final.mp4', '-frames:v', '1', 'thumb.jpg']);

const audioSec = durs.reduce((a, b) => a + b, 0);
const cost = {
  voice: audioSec * 25 * (PRICE[VOICE_MODEL] ?? 0), // ~25 audio tokens per second (estimate)
  images: SCENES.length * PRICE.image,
  timings: heard.reduce((n, h) => n + h.seconds, 0) * PRICE.whisperPerSec,
};
writeFileSync(join(OUT, 'run.json'), JSON.stringify({
  madeAt: new Date().toISOString(),
  models: { voice: VOICE_MODEL, voiceName: VOICE, image: IMAGE_MODEL, timings: WHISPER },
  imageSeed: SEED, size: `${W}x${H}`, fps: FPS,
  finalSeconds: Math.round(duration('final.mp4') * 100) / 100,
  estimatedCostUsd: Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, Math.round(v * 1e6) / 1e6])),
  scenes: sceneLog,
}, null, 2));
console.log(`\nfinal.mp4: ${duration('final.mp4').toFixed(2)}s, made in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
console.log(`Estimated cost: voice $${cost.voice.toFixed(4)}, images $${cost.images.toFixed(4)}, timings $${cost.timings.toFixed(4)}, total $${(cost.voice + cost.images + cost.timings).toFixed(4)}`);
console.log(OUT);
