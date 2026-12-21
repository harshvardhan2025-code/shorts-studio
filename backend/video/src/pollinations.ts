/**
 * Pollinations REST client: voice, word timings and images. Requests and errors are documented in docs/pollinations.md.
 * The key goes in `Authorization: Bearer sk_...` and is never logged.
 */
export interface HeardWord { word: string; start: number; end: number }
export interface Pollinations {
  speech(model: string, voice: string, text: string): Promise<Uint8Array>
  /** Words with start and end in seconds; `seconds` is the audio length Pollinations charged for. */
  transcribe(model: string, audio: Uint8Array, lang: 'en' | 'hi'): Promise<{ words: HeardWord[]; seconds: number }>
  image(model: string, prompt: string, o: { seed: number; width: number; height: number }): Promise<Uint8Array>
  /** A silent MP4 clip of `seconds`. Billed per second on the paid balance. */
  video(model: string, prompt: string, o: { seconds: number; aspectRatio: string }): Promise<Uint8Array>
}

const BASE = 'https://gen.pollinations.ai'
/** Busy or rate-limited replies are retried after these waits, then the call fails. */
const RETRY_WAITS_MS = [3000, 10000, 30000]
const RETRYABLE = new Set([429, 500, 502, 503, 504])

export function makePollinations(o: { apiKey: string; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; baseUrl?: string }): Pollinations {
  const f = o.fetch ?? fetch
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)))
  const base = o.baseUrl ?? BASE
  const auth = { Authorization: `Bearer ${o.apiKey}` }

  async function send(what: string, url: string, init: () => RequestInit, timeoutMs = 120000): Promise<Response> {
    let last = ''
    for (let i = 0; i <= RETRY_WAITS_MS.length; i++) {
      if (i > 0) await sleep(RETRY_WAITS_MS[i - 1]!)
      let res: Response
      try {
        res = await f(url, { ...init(), signal: AbortSignal.timeout(timeoutMs) })
      } catch (e) {
        last = e instanceof Error ? e.message : String(e)
        continue
      }
      // Timings come back as JSON; voice and images as a file. A JSON reply to a file request is an error message.
      const isJson = (res.headers.get('content-type') ?? '').includes('json')
      if (res.ok && isJson === (what === 'timings')) return res
      const body = await res.text()
      let message = body.slice(0, 200)
      try { message = JSON.parse(body)?.error?.message ?? message } catch { /* not JSON */ }
      last = `${res.status} ${message}`
      if (!RETRYABLE.has(res.status)) break
    }
    throw new Error(`Pollinations ${what} failed: ${last}`)
  }

  return {
    async speech(model, voice, text) {
      const res = await send('voice', `${base}/v1/audio/speech`, () => ({
        method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, voice, input: text }),
      }))
      return new Uint8Array(await res.arrayBuffer())
    },
    async transcribe(model, audio, lang) {
      const res = await send('timings', `${base}/v1/audio/transcriptions`, () => {
        const form = new FormData()
        form.append('model', model)
        form.append('language', lang)
        form.append('response_format', 'verbose_json')
        form.append('timestamp_granularities[]', 'word')
        form.append('file', new Blob([audio as BlobPart], { type: 'audio/wav' }), 'scene.wav')
        return { method: 'POST', headers: auth, body: form }
      })
      const j = (await res.json()) as { words?: HeardWord[]; usage?: { seconds?: number } }
      const words = (j.words ?? [])
        .map((w) => ({ word: String(w.word).trim(), start: Number(w.start), end: Number(w.end) }))
        .filter((w) => /[\p{L}\p{N}]/u.test(w.word))
      return { words, seconds: Number(j.usage?.seconds ?? 0) }
    },
    async image(model, prompt, { seed, width, height }) {
      const q = new URLSearchParams({ model, width: String(width), height: String(height), seed: String(seed), nologo: 'true' })
      const res = await send('image', `${base}/image/${encodeURIComponent(prompt)}?${q}`, () => ({ headers: auth }))
      return new Uint8Array(await res.arrayBuffer())
    },
    async video(model, prompt, { seconds, aspectRatio }) {
      // audio=false: the voice is ours, so no sound track. A clip takes a minute or two to make.
      const q = new URLSearchParams({ model, duration: String(seconds), aspectRatio, audio: 'false' })
      const res = await send('video', `${base}/video/${encodeURIComponent(prompt)}?${q}`, () => ({ headers: auth }), 600000)
      return new Uint8Array(await res.arrayBuffer())
    },
  }
}
