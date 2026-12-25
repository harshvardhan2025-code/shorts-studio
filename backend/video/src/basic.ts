import { clipRequest, imageLook, imageRequest, videoLook } from '@shorts/prompts'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MY_VOICE_ID, sumUsd, usageItem } from '@shorts/core'
import type { ImageGen, Providers, SceneClipGen, Renderer, TTS, WordTiming } from '@shorts/providers'
import { baseReference, cueFor, NARRATOR, pickVoice, BASE_VOICES, PREMIUM_VOICES } from './voices'
import { alignWords, buildAss } from './captions'
import { zoompanFor } from './motion'
import { buildMix, cuesFor } from './sound'
import { basicConfig, type BasicConfig } from './config'
import { durationOf, ffmpeg, loudnessOf } from './ffmpeg'
import type { Pollinations } from './pollinations'

export interface BasicDeps { pollinations: Pollinations; /** Voices are ElevenLabs presets (needs `videoPollinations`, the key that can spend paid balance) instead of cloned base voices. */ premiumVoice?: boolean; /** The user's own voice (their saved sample). Scenes asked for as `MY_VOICE_ID` are cloned from it. */ myVoice?: { audio: Uint8Array; mime: string }; /** Client for video clips only (a key allowed to spend the paid balance); defaults to `pollinations`. */ videoPollinations?: Pollinations; config?: BasicConfig; /** Voice speed, 1 is normal. */ tempo?: number }

async function inTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'basic-'))
  try { return await fn(dir) } finally { await rm(dir, { recursive: true, force: true }) }
}

/**
 * Shorten any pause over 0.3s to 0.2s, cut silence at the start, add 0.15s at the end as the gap before the next
 * scene. Cheap voices sometimes leave multi-second silences; this keeps a picture from hanging on screen.
 */
const TRIM_PAUSES = 'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.3:stop_threshold=-45dB:stop_silence=0.2,apad=pad_dur=0.15'

/**
 * Voice for one scene: pick the character's voice from the catalog, speak, trim pauses, measure, then time each word
 * with Whisper. `premium` (a client on the paid balance) uses an ElevenLabs preset; otherwise the base catalog's
 * reference clip is cloned. The speaking character's name (`voiceId`) breaks ties between equally close voices, so the
 * same character always sounds the same.
 */
export function basicVoice(pol: Pollinations, cfg: BasicConfig, tempo = 1, premium?: Pollinations, mine?: { audio: Uint8Array; mime: string }): TTS {
  return {
    async speak(text, voiceId, lang, spec) {
      const who = spec ?? NARRATOR
      let raw: Uint8Array
      let model: string
      let tokensPerSecond: number
      if (voiceId === MY_VOICE_ID && mine) {
        // The user's own voice, whatever the premium switch says: it is cloned from their sample (free Quest credit).
        ;({ model, tokensPerSecond } = cfg.voice.base)
        const up = await pol.uploadReference(mine.audio, mine.mime)
        try { raw = await pol.speech(model, 'alloy', text, { referenceAudio: up.url }) } finally { await pol.deleteUpload(up.id) }
      } else if (premium) {
        const entry = pickVoice(PREMIUM_VOICES, who, voiceId)
        ;({ model, tokensPerSecond } = cfg.voice.premium)
        raw = await premium.speech(model, entry.voice, cueFor(entry, who) + text)
      } else {
        const entry = pickVoice(BASE_VOICES, who, voiceId)
        ;({ model, tokensPerSecond } = cfg.voice.base)
        // The clip goes up, is cloned for this one line, and is removed again, so nothing is left on their storage.
        const up = await pol.uploadReference(await baseReference(entry.id, lang), 'audio/mpeg')
        try { raw = await pol.speech(model, 'alloy', text, { referenceAudio: up.url }) } finally { await pol.deleteUpload(up.id) }
      }
      const { audio, durationS } = await inTempDir(async (dir) => {
        await writeFile(join(dir, 'raw.mp3'), raw)
        await ffmpeg(['-i', 'raw.mp3', '-af', tempo === 1 ? TRIM_PAUSES : `${TRIM_PAUSES},atempo=${tempo}`, '-ar', '44100', '-ac', '1', 'clip.wav'], dir)
        return { audio: new Uint8Array(await readFile(join(dir, 'clip.wav'))), durationS: await durationOf('clip.wav', dir) }
      })
      const heard = await pol.transcribe(cfg.timingsModel, audio, lang)
      const { words } = alignWords(text, heard.words, durationS)
      const usage = [
        usageItem('voice', 'pollinations', model, 'audio_tokens', Math.round(durationS * tokensPerSecond)),
        usageItem('timings', 'pollinations', cfg.timingsModel, 'audio_seconds', heard.seconds || Math.ceil(durationS)),
      ]
      return { audio, words, durationS: +durationS.toFixed(3), usd: sumUsd(usage), usage }
    },
  }
}

export function basicImages(pol: Pollinations, cfg: BasicConfig): ImageGen {
  return {
    async generate(prompt, o) {
      const look = (!cfg.forceStyle.image && imageLook(o.style)) || cfg.style
      const file = await pol.image(cfg.imageModel, imageRequest(prompt, look), { seed: o.seed, width: o.width, height: o.height })
      const usage = [usageItem('image', 'pollinations', cfg.imageModel, 'images', 1)]
      return { file, usd: sumUsd(usage), usage }
    },
  }
}

/** One silent video clip per scene. The clip length is the scene's, rounded up and kept within what the model makes. */
export function basicSceneClips(pol: Pollinations, cfg: BasicConfig): SceneClipGen {
  return {
    async generate(prompt, o) {
      const seconds = Math.min(cfg.video.maxS, Math.max(cfg.video.minS, Math.ceil(o.seconds)))
      const file = await pol.video(cfg.video.model, clipRequest(prompt, (!cfg.forceStyle.video && videoLook(o.style)) || cfg.video.style), { seconds, aspectRatio: '9:16' })
      const usage = [usageItem('video', 'pollinations', cfg.video.model, 'video_seconds', seconds)]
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
    async render({ scenes, script }) {
      if (!scenes?.length) throw new Error('Basic video needs scenes (voice and picture per scene)')
      return inTempDir(async (dir) => {
        const words: WordTiming[] = []
        let offset = 0
        for (const [i, s] of scenes.entries()) {
          await writeFile(join(dir, `voice${i}.wav`), s.audio)
          for (const w of s.words) words.push({ word: w.word, startS: w.startS + offset, endS: w.endS + offset })
          const n = Math.max(1, Math.ceil(s.durationS * fps))
          const encode = ['-filter_threads', THREADS, '-frames:v', String(n), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-threads', THREADS, '-c:a', 'pcm_s16le', '-shortest', `scene${i}.mkv`]
          if (s.video) {
            // A generated clip: fitted to the voice length. Longer is cut; shorter is slowed down a little (at most 1.3x),
            // then its last frame is held for the rest. Its own sound track, if any, is dropped.
            await writeFile(join(dir, `video${i}.mp4`), s.video)
            const clipS = await durationOf(`video${i}.mp4`, dir)
            const slow = clipS > 0 && clipS < s.durationS ? Math.min(1.3, s.durationS / clipS) : 1
            await ffmpeg(['-i', `video${i}.mp4`, '-i', `voice${i}.wav`, '-map', '0:v:0', '-map', '1:a:0',
              '-vf', `setpts=${slow.toFixed(4)}*PTS,fps=${fps},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},tpad=stop_mode=clone:stop_duration=${Math.ceil(s.durationS)},format=yuv420p`,
              ...encode], dir)
          } else {
            if (!s.image) throw new Error(`Scene ${i + 1} has neither a picture nor a video clip`)
            await writeFile(join(dir, `image${i}.jpg`), s.image)
            // Upscale first so the zoom moves smoothly instead of jumping pixel by pixel.
            await ffmpeg(['-loop', '1', '-i', `image${i}.jpg`, '-i', `voice${i}.wav`,
              '-vf', `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},${zoompanFor(s.shot, i, n, { width: W, height: H, fps })},format=yuv420p`,
              ...encode], dir)
          }
          offset += s.durationS
        }
        // The hook shows as big text over the first picture while it is spoken.
        await writeFile(join(dir, 'captions.ass'), buildAss(words, { font: cfg.font, width: W, height: H, hook: script?.hook ? { text: script.hook, untilS: Math.min(2.4, scenes[0]!.durationS) } : undefined }), 'utf8')
        const totalS = scenes.reduce((t, s) => t + s.durationS, 0)
        const mix = buildMix({ cues: cfg.sound.sfx ? cuesFor(scenes) : [], totalS, music: cfg.sound.music })
        // One input read in order (concat demuxer), not one decoder per scene: each decoder would start a thread per
        // host core and hold its own frame buffers. '-threads' before '-i' caps the decoder.
        await writeFile(join(dir, 'list.txt'), scenes.map((_, i) => `file 'scene${i}.mkv'`).join('\n'), 'utf8')
        const extra = (mix?.sources ?? []).flatMap((spec) => ['-f', 'lavfi', '-i', spec])
        const audio = mix ? `${mix.graph};[mix]loudnorm=I=-14:TP=-1.5:LRA=11[ao]` : '[0:a]loudnorm=I=-14:TP=-1.5:LRA=11[ao]'
        await ffmpeg(['-threads', THREADS, '-f', 'concat', '-safe', '0', '-i', 'list.txt', ...extra, '-filter_threads', THREADS, '-filter_complex', `[0:v]ass=captions.ass[vo];${audio}`,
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
  // Basic shorts use pictures; Pro shorts use video clips (when SCENE_VIDEO is not off).
  return {
    ...base, tts: basicVoice(d.pollinations, cfg, d.tempo, d.premiumVoice ? (d.videoPollinations ?? d.pollinations) : undefined, d.myVoice), images: basicImages(d.pollinations, cfg), renderer: basicRenderer(cfg),
    ...(cfg.video.on ? { sceneClips: basicSceneClips(d.videoPollinations ?? d.pollinations, cfg) } : {}),
  }
}
