import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sumUsd, usageItem } from '@shorts/core'
import type { ImageGen, Providers, Renderer, TTS, WordTiming } from '@shorts/providers'
import { alignWords, buildAss } from './captions'
import { basicConfig, type BasicConfig } from './config'
import { durationOf, ffmpeg, loudnessOf } from './ffmpeg'
import type { Pollinations } from './pollinations'

export interface BasicDeps { pollinations: Pollinations; config?: BasicConfig; /** Voice speed, 1 is normal. */ tempo?: number }

async function inTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'basic-'))
  try { return await fn(dir) } finally { await rm(dir, { recursive: true, force: true }) }
}

/**
 * Shorten any pause over 0.3s to 0.2s, cut silence at the start, add 0.15s at the end as the gap before the next
 * scene. Cheap voices sometimes leave multi-second silences; this keeps a picture from hanging on screen.
 */
const TRIM_PAUSES = 'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.3:stop_threshold=-45dB:stop_silence=0.2,apad=pad_dur=0.15'

/** Voice for one scene: speak, trim pauses, measure, then time each word with Whisper. */
export function basicVoice(pol: Pollinations, cfg: BasicConfig, tempo = 1): TTS {
  return {
    async speak(text, _voiceId, lang) {
      const v = cfg.voice[lang]
      const raw = await pol.speech(v.model, v.voice, text)
      const { audio, durationS } = await inTempDir(async (dir) => {
        await writeFile(join(dir, 'raw.mp3'), raw)
        await ffmpeg(['-i', 'raw.mp3', '-af', tempo === 1 ? TRIM_PAUSES : `${TRIM_PAUSES},atempo=${tempo}`, '-ar', '44100', '-ac', '1', 'clip.wav'], dir)
        return { audio: new Uint8Array(await readFile(join(dir, 'clip.wav'))), durationS: await durationOf('clip.wav', dir) }
      })
      const heard = await pol.transcribe(cfg.timingsModel, audio, lang)
      const { words } = alignWords(text, heard.words, durationS)
      const usage = [
        usageItem('voice', 'pollinations', v.model, 'audio_tokens', Math.round(durationS * cfg.audioTokensPerSecond)),
        usageItem('timings', 'pollinations', cfg.timingsModel, 'audio_seconds', heard.seconds || Math.ceil(durationS)),
      ]
      return { audio, words, durationS: +durationS.toFixed(3), usd: sumUsd(usage), usage }
    },
  }
}

export function basicImages(pol: Pollinations, cfg: BasicConfig): ImageGen {
  return {
    async generate(prompt, o) {
      const file = await pol.image(cfg.imageModel, `${prompt}, ${cfg.style}`, o)
      const usage = [usageItem('image', 'pollinations', cfg.imageModel, 'images', 1)]
      return { file, usd: sumUsd(usage), usage }
    },
  }
}

/**
 * Each scene's picture stays on screen exactly as long as its voice clip, with a slow zoom (in, out, in...).
 * Scenes are joined and the captions burned in. Output: H.264 + AAC, 1080x1920, 30 fps, plus a thumbnail.
 */
/**
 * A container sees every core of its host, and x264 keeps a set of frame buffers per thread, so cap it. Measured
 * on a 6-scene, 48 s short (1080x1920): the final step peaked at about 1 GB with default threads and the medium
 * preset, 710 MB with 4 threads, 490 MB with 2 threads and veryfast, and 330 MB with the single concat input and
 * decoder threads capped too (620 MB if the decoders may use 32 threads, as on a many-core host). A Railway plan
 * has 1 GB for everything, and ffmpeg was killed there at the earlier settings.
 */
const THREADS = process.env.FFMPEG_THREADS || '2'

export function basicRenderer(cfg: BasicConfig): Renderer {
  const { width: W, height: H, fps } = cfg
  return {
    async render({ scenes }) {
      if (!scenes?.length) throw new Error('Basic video needs scenes (voice and picture per scene)')
      return inTempDir(async (dir) => {
        const words: WordTiming[] = []
        let offset = 0
        for (const [i, s] of scenes.entries()) {
          await writeFile(join(dir, `image${i}.jpg`), s.image)
          await writeFile(join(dir, `voice${i}.wav`), s.audio)
          for (const w of s.words) words.push({ word: w.word, startS: w.startS + offset, endS: w.endS + offset })
          // Upscale first so the zoom moves smoothly instead of jumping pixel by pixel.
          const n = Math.max(1, Math.ceil(s.durationS * fps))
          const z = i % 2 === 0 ? `1+0.12*on/${n}` : `1.12-0.12*on/${n}`
          await ffmpeg(['-loop', '1', '-i', `image${i}.jpg`, '-i', `voice${i}.wav`,
            '-vf', `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${n}:s=${W}x${H}:fps=${fps},format=yuv420p`,
            '-filter_threads', THREADS, '-frames:v', String(n), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-threads', THREADS, '-c:a', 'pcm_s16le', '-shortest', `scene${i}.mkv`], dir)
          offset += s.durationS
        }
        await writeFile(join(dir, 'captions.ass'), buildAss(words, { font: cfg.font, width: W, height: H }), 'utf8')
        // One input read in order (concat demuxer), not one decoder per scene: each decoder would start a thread per
        // host core and hold its own frame buffers. '-threads' before '-i' caps the decoder.
        await writeFile(join(dir, 'list.txt'), scenes.map((_, i) => `file 'scene${i}.mkv'`).join('\n'), 'utf8')
        await ffmpeg(['-threads', THREADS, '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-filter_threads', THREADS, '-filter_complex', '[0:v]ass=captions.ass[vo];[0:a]loudnorm=I=-14:TP=-1.5:LRA=11[ao]',
          '-map', '[vo]', '-map', '[ao]', '-ar', '44100', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-threads', THREADS, '-c:a', 'aac', '-b:a', '160k',
          '-movflags', '+faststart', 'final.mp4'], dir)
        await ffmpeg(['-ss', '1', '-i', 'final.mp4', '-frames:v', '1', '-q:v', '3', 'thumb.jpg'], dir)
        return {
          file: new Uint8Array(await readFile(join(dir, 'final.mp4'))),
          thumb: new Uint8Array(await readFile(join(dir, 'thumb.jpg'))),
          durationS: +(await durationOf('final.mp4', dir)).toFixed(2),
          firstWordAtS: words[0]?.startS ?? 0,
          width: W, height: H, loudnessLufs: await loudnessOf('final.mp4', dir),
          usd: 0,
        }
      })
    },
  }
}

/**
 * Turns the pipeline's media steps into a Basic short: voice per scene, one picture per scene, captions, assembly.
 * Script, topics and storage stay whatever `base` provides.
 */
export function withBasic(base: Providers, d: BasicDeps): Providers {
  const cfg = d.config ?? basicConfig()
  return { ...base, tts: basicVoice(d.pollinations, cfg, d.tempo), images: basicImages(d.pollinations, cfg), renderer: basicRenderer(cfg) }
}
