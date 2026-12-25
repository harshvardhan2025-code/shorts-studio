/**
 * Checks and normalises a user's voice sample before it is stored. The clip comes from the browser's recorder (the user
 * reads `VOICE_PROMPTS`) or is a file the user uploads. Out: mono 24 kHz mp3, 5 to 30 s. Every rejection is a
 * `SampleError` whose message is written for the user and shown as it is.
 */
import { VOICE_SAMPLE_SENTENCES } from '@shorts/prompts'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BasicConfig } from './config'
import { durationOf, ffmpeg, loudnessOf } from './ffmpeg'
import type { Pollinations } from './pollinations'

/** The sentence a user reads when recording (the wording is in `@shorts/prompts`). */
export const VOICE_PROMPTS: Record<'en' | 'hi', string> = VOICE_SAMPLE_SENTENCES

export const SAMPLE_MIN_S = 5
export const SAMPLE_MAX_S = 30
/** Share of the prompt's words that must be heard in a recording. Whisper misspells Hindi, so it is not higher. */
export const PROMPT_MATCH = 0.5
/** An upload must have at least this many words of clear speech in it. */
export const UPLOAD_MIN_WORDS = 8

export class SampleError extends Error {}

const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Share of the prompt's words found among the heard words (each heard word is used once). */
export function promptMatch(prompt: string, heard: string[]): number {
  const pool = new Map<string, number>()
  for (const w of heard.flatMap(wordsOf)) pool.set(w, (pool.get(w) ?? 0) + 1)
  const want = wordsOf(prompt)
  let hit = 0
  for (const w of want) { const n = pool.get(w) ?? 0; if (n > 0) { hit++; pool.set(w, n - 1) } }
  return want.length ? hit / want.length : 0
}

export async function prepareSample(
  pol: Pollinations, cfg: BasicConfig, input: { audio: Uint8Array; lang: 'en' | 'hi'; source: 'recorded' | 'uploaded' },
): Promise<{ audio: Uint8Array; mime: 'audio/mpeg'; seconds: number }> {
  const dir = await mkdtemp(join(tmpdir(), 'voice-'))
  try {
    await writeFile(join(dir, 'in.bin'), input.audio)
    try {
      // `-t 30` keeps the first 30 s. loudnorm brings a quiet phone recording up to a steady level.
      await ffmpeg(['-i', 'in.bin', '-vn', '-t', String(SAMPLE_MAX_S), '-ac', '1', '-ar', '24000', '-af', 'loudnorm=I=-18:TP=-2', '-b:a', '96k', 'out.mp3'], dir)
    } catch {
      throw new SampleError('We could not read that audio. Use an mp3, wav, m4a, ogg or webm file, or record again.')
    }
    const seconds = await durationOf('out.mp3', dir)
    if (seconds < SAMPLE_MIN_S) throw new SampleError(input.source === 'recorded' ? 'That was too short. Read the whole sentence.' : `That clip is too short. Use at least ${SAMPLE_MIN_S} seconds of you speaking.`)
    const lufs = await loudnessOf('out.mp3', dir)
    if (lufs === undefined || lufs < -50) throw new SampleError(input.source === 'recorded' ? 'We could not hear you. Check your microphone and record again.' : 'We could not hear speech in that file. Use a clearer recording.')

    // Whisper reads the clip back: a recording must say the sentence, an upload must contain real speech.
    await ffmpeg(['-i', 'out.mp3', '-ac', '1', '-ar', '16000', 'check.wav'], dir)
    const heard = await pol.transcribe(cfg.timingsModel, new Uint8Array(await readFile(join(dir, 'check.wav'))), input.lang)
    const words = heard.words.map((w) => w.word)
    if (input.source === 'recorded') {
      if (promptMatch(VOICE_PROMPTS[input.lang], words) < PROMPT_MATCH) throw new SampleError('That did not sound like the sentence on screen. Read it as written, in the language you chose.')
    } else if (words.length < UPLOAD_MIN_WORDS) {
      throw new SampleError('We could not hear clear speech in that file. Use one person speaking, with little noise or music, in the language you chose.')
    }
    return { audio: new Uint8Array(await readFile(join(dir, 'out.mp3'))), mime: 'audio/mpeg', seconds: +seconds.toFixed(2) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
