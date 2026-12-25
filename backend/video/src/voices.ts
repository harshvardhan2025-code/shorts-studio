/**
 * The two voice catalogs and the matching of a character to a voice.
 *
 * - **Base voices:** reference clips we made once (`backend/video/voices/base/<lang>/<id>.mp3`, about 10 s each, one per
 *   language because an English reference reading Hindi came out garbled). Speech is `zyphra/zonos3-mini` cloning the clip
 *   (`reference_audio`), free Quest credit.
 * - **Premium voices:** ElevenLabs presets (`elevenlabs/eleven-v4`, paid balance). The list is what Pollinations offers;
 *   gender and pitch were measured (experiments/build-voice-catalogs.mjs), age and tags come from ElevenLabs' own voice
 *   descriptions and have not been checked by ear.
 *
 * A character carries `voice: { gender, age, tone }` from the script; `pickVoice` chooses the closest entry.
 */
import { VOICE_CUES } from '@shorts/prompts'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { VoiceSpec } from '@shorts/core'

export type Age = VoiceSpec['age']
export interface VoiceEntry {
  id: string
  gender: VoiceSpec['gender']
  age: Age
  /** Words a character's `tone` is matched against. */
  tags: string[]
  /** Median pitch measured on the sample, Hz. */
  hz: number
}
export interface BaseVoice extends VoiceEntry { description: string }
export interface PremiumVoice extends VoiceEntry { voice: string; description: string }

/** Base catalog: ids are the file names. Pitch is measured on the English clip. */
export const BASE_VOICES: BaseVoice[] = [
  { id: 'man-adult', gender: 'male', age: 'adult', tags: ['calm', 'warm', 'friendly', 'narrator', 'storyteller'], hz: 124, description: 'A grown man, calm and warm, a good storyteller.' },
  { id: 'man-deep', gender: 'male', age: 'adult', tags: ['deep', 'gruff', 'powerful', 'heavy', 'villain', 'king', 'stern', 'loud'], hz: 105, description: 'A very deep, gruff, powerful man, slow and heavy, like a lion king.' },
  { id: 'young-man', gender: 'male', age: 'young', tags: ['energetic', 'friendly', 'bright', 'cheerful', 'playful'], hz: 197, description: 'A young man in his twenties, energetic and friendly.' },
  { id: 'man-elder', gender: 'male', age: 'elder', tags: ['old', 'wise', 'warm', 'slow', 'gentle', 'shaky', 'grandfather'], hz: 110, description: 'An old grandfather, a little shaky, warm and slow.' },
  { id: 'woman-adult', gender: 'female', age: 'adult', tags: ['calm', 'warm', 'friendly', 'narrator', 'storyteller', 'kind'], hz: 168, description: 'A grown woman, calm and warm.' },
  { id: 'young-woman', gender: 'female', age: 'young', tags: ['bright', 'friendly', 'cheerful', 'energetic', 'playful'], hz: 222, description: 'A young woman in her twenties, bright and friendly.' },
  { id: 'woman-elder', gender: 'female', age: 'elder', tags: ['old', 'wise', 'warm', 'slow', 'gentle', 'grandmother', 'kind'], hz: 188, description: 'An old grandmother, warm, gentle and slow.' },
  { id: 'girl', gender: 'female', age: 'child', tags: ['cheerful', 'bright', 'clear', 'playful', 'high', 'sweet'], hz: 261, description: 'A cheerful 9 year old girl, high and clear.' },
  { id: 'boy', gender: 'male', age: 'child', tags: ['playful', 'energetic', 'high', 'cheerful', 'cheeky'], hz: 320, description: 'A playful 8 year old boy, energetic.' },
  { id: 'tiny-child', gender: 'female', age: 'child', tags: ['tiny', 'small', 'squeaky', 'playful', 'baby', 'little'], hz: 343, description: 'A small 6 year old child, very high, playful. Fits small creatures.' },
]

/**
 * Premium catalog: the ElevenLabs presets Pollinations lists (listed and measured 22 Dec 2026). There is no child preset
 * and no old woman: those get a delivery cue (see `cueFor`).
 */
export const PREMIUM_VOICES: PremiumVoice[] = [
  { id: 'rachel', voice: 'rachel', gender: 'female', age: 'young', tags: ['calm', 'clear', 'narrator', 'american'], hz: 160, description: 'Calm, clear young woman, good for narration.' },
  { id: 'domi', voice: 'domi', gender: 'female', age: 'young', tags: ['strong', 'confident', 'bold'], hz: 181, description: 'Strong, confident young woman.' },
  { id: 'bella', voice: 'bella', gender: 'female', age: 'young', tags: ['soft', 'warm', 'gentle', 'sweet'], hz: 200, description: 'Soft, warm young woman.' },
  { id: 'elli', voice: 'elli', gender: 'female', age: 'young', tags: ['bright', 'youthful', 'emotional', 'playful', 'cheerful', 'high', 'tiny', 'small', 'squeaky', 'little'], hz: 219, description: 'Bright, youthful, emotional. The base for a girl or a small child.' },
  { id: 'charlotte', voice: 'charlotte', gender: 'female', age: 'adult', tags: ['smooth', 'sly', 'seductive', 'mysterious', 'witch'], hz: 158, description: 'Smooth, slightly mysterious woman.' },
  { id: 'dorothy', voice: 'dorothy', gender: 'female', age: 'young', tags: ['pleasant', 'british', 'friendly', 'clear'], hz: 178, description: 'Pleasant British young woman.' },
  { id: 'sarah', voice: 'sarah', gender: 'female', age: 'young', tags: ['soft', 'news', 'clear', 'calm'], hz: 200, description: 'Soft, clear young woman.' },
  { id: 'emily', voice: 'emily', gender: 'female', age: 'young', tags: ['calm', 'gentle', 'quiet'], hz: 166, description: 'Calm, gentle young woman.' },
  { id: 'lily', voice: 'lily', gender: 'female', age: 'adult', tags: ['warm', 'british', 'kind', 'mother'], hz: 177, description: 'Warm British woman.' },
  { id: 'matilda', voice: 'matilda', gender: 'female', age: 'adult', tags: ['warm', 'friendly', 'kind', 'grandmother', 'mother'], hz: 183, description: 'Warm, friendly woman. Also the base for an old woman.' },
  { id: 'adam', voice: 'adam', gender: 'male', age: 'adult', tags: ['deep', 'calm', 'narrator', 'american'], hz: 121, description: 'Deep, calm man.' },
  { id: 'antoni', voice: 'antoni', gender: 'male', age: 'young', tags: ['friendly', 'smooth', 'warm', 'cheerful'], hz: 128, description: 'Well-rounded, friendly young man.' },
  { id: 'arnold', voice: 'arnold', gender: 'male', age: 'adult', tags: ['crisp', 'strong', 'stern', 'loud', 'villain'], hz: 127, description: 'Crisp, strong man.' },
  { id: 'josh', voice: 'josh', gender: 'male', age: 'young', tags: ['deep', 'confident', 'energetic'], hz: 128, description: 'Young man with a deep voice.' },
  { id: 'sam', voice: 'sam', gender: 'male', age: 'young', tags: ['raspy', 'gruff', 'cheeky', 'dynamic'], hz: 135, description: 'Raspy young man.' },
  { id: 'daniel', voice: 'daniel', gender: 'male', age: 'adult', tags: ['deep', 'british', 'authoritative', 'news', 'stern', 'king'], hz: 119, description: 'Deep, authoritative British man.' },
  { id: 'charlie', voice: 'charlie', gender: 'male', age: 'young', tags: ['casual', 'friendly', 'cheerful', 'australian'], hz: 124, description: 'Casual, friendly Australian young man.' },
  { id: 'james', voice: 'james', gender: 'male', age: 'elder', tags: ['calm', 'old', 'wise', 'slow', 'australian'], hz: 121, description: 'Calm, older Australian man.' },
  { id: 'fin', voice: 'fin', gender: 'male', age: 'elder', tags: ['old', 'sailor', 'irish', 'gruff', 'wise'], hz: 223, description: 'Old Irish sailor type. (The 223 Hz pitch reading is a measurement error; it is a man.)' },
  { id: 'callum', voice: 'callum', gender: 'male', age: 'adult', tags: ['hoarse', 'intense', 'gruff', 'villain', 'sly'], hz: 132, description: 'Hoarse, intense man.' },
  { id: 'liam', voice: 'liam', gender: 'male', age: 'young', tags: ['articulate', 'clear', 'bright', 'friendly'], hz: 115, description: 'Articulate young man.' },
  { id: 'george', voice: 'george', gender: 'male', age: 'adult', tags: ['warm', 'british', 'storyteller', 'raspy', 'narrator'], hz: 129, description: 'Warm British storyteller.' },
  { id: 'brian', voice: 'brian', gender: 'male', age: 'adult', tags: ['deep', 'resonant', 'narrator', 'storyteller', 'comforting'], hz: 105, description: 'Deep, resonant narrator.' },
  { id: 'bill', voice: 'bill', gender: 'male', age: 'elder', tags: ['trustworthy', 'old', 'wise', 'documentary', 'grandfather'], hz: 133, description: 'Trustworthy older man.' },
]

const AGE_RANK: Record<Age, number> = { child: 0, young: 1, adult: 2, elder: 3 }
/** The voice used when a scene has no speaking character. */
export const NARRATOR: VoiceSpec = { gender: 'male', age: 'adult', tone: 'calm warm narrator storyteller' }

const words = (s: string | undefined) => (s ?? '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2)
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7)

/**
 * The closest entry: the right gender first (an entry of the other gender is only used when none of that gender
 * exists), then the nearest age, then the most shared tone words. Entries equally close are told apart by `seed` (the
 * character's name), so one character always gets the same voice and two characters usually get different ones.
 */
export function pickVoice<T extends VoiceEntry>(catalog: readonly T[], spec: VoiceSpec, seed = ''): T {
  const want = new Set(words(spec.tone))
  const score = (e: VoiceEntry) =>
    (e.gender === spec.gender ? 0 : 100) + Math.abs(AGE_RANK[e.age] - AGE_RANK[spec.age]) * 3 - e.tags.filter((t) => want.has(t)).length
  const best = Math.min(...catalog.map(score))
  const tied = catalog.filter((e) => score(e) === best)
  return tied[hash(seed) % tied.length]!
}

/**
 * ElevenLabs has no child presets and no old women, so a character that old (or young) gets a delivery cue before the
 * line when the chosen preset is not already that age. Whisper does not read the cue back (tested 22 Dec 2026).
 */
export function cueFor(entry: VoiceEntry, spec: VoiceSpec): string {
  return entry.age === spec.age ? '' : (VOICE_CUES[spec.age] ?? '')
}

const here = dirname(fileURLToPath(import.meta.url))
const cache = new Map<string, Uint8Array>()
/** The bytes of a base voice's reference clip, for a language. Read once. */
export async function baseReference(id: string, lang: 'en' | 'hi'): Promise<Uint8Array> {
  const path = join(here, '..', 'voices', 'base', lang, `${id}.mp3`)
  let b = cache.get(path)
  if (!b) { b = new Uint8Array(await readFile(path)); cache.set(path, b) }
  return b
}
