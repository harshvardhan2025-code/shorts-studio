import { z } from 'zod'
import { USE_WHERE_MAX } from '@shorts/db'

/** Largest file accepted: about 60 s of a phone recording or a few minutes of mp3. Only the first 30 s are kept. */
export const MAX_VOICE_BYTES = 8 * 1024 * 1024

export type UploadCheck = { ok: true; lang: 'en' | 'hi'; source: 'recorded' | 'uploaded' } | { ok: false; status: number; error: string }

/** Checks the headers and size of a voice upload, before the audio is read or any service is called. */
export function checkUpload(h: { get(name: string): string | null }): UploadCheck {
  if (h.get('x-voice-consent') !== 'yes') return { ok: false, status: 400, error: 'Confirm that this is your own voice, or that you may use it, first.' }
  const lang = h.get('x-voice-lang'), source = h.get('x-voice-source')
  if (lang !== 'en' && lang !== 'hi') return { ok: false, status: 400, error: 'Choose the language of the voice: English or Hindi.' }
  if (source !== 'recorded' && source !== 'uploaded') return { ok: false, status: 400, error: 'Say whether the voice was recorded or uploaded.' }
  const length = Number(h.get('content-length') ?? NaN)
  if (!Number.isFinite(length) || length <= 0) return { ok: false, status: 400, error: 'No audio was sent.' }
  if (length > MAX_VOICE_BYTES) return { ok: false, status: 413, error: 'That file is too large. Use a clip of up to about a minute.' }
  return { ok: true, lang, source }
}

export const VoicePatch = z.object({ enabled: z.boolean().optional(), useWhere: z.string().max(USE_WHERE_MAX).optional() })
  .refine((v) => v.enabled !== undefined || v.useWhere !== undefined, { message: 'Nothing to change.' })
