/** Minimal client for the Gemini Interactions API (REST). */
export const DEFAULT_MODEL = 'gemini-3.8-flash'
const URL = 'https://generativelanguage.googleapis.com/v1beta/interactions'

export function extractJsonText(body: any): string {
  const steps: any[] = body?.steps ?? []
  const output = steps.filter((s) => s.type === 'model_output')
  const text: string = body?.output_text ?? (output.length ? output : steps)
    .flatMap((s) => s.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
  return String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim()
}

/**
 * Used in this order when the main model cannot answer. Each has its own free quota.
 * gemini-3.7-flash is left out on purpose: it shares the 3.8 quota.
 */
export const DEFAULT_FALLBACKS = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']

/** Busy or rate-limited replies are retried after these waits. */
const RETRY_WAITS_MS = [5000, 15000, 40000]
const RETRYABLE = new Set([429, 500, 502, 503, 504])
/** Stands in for a call that got no reply (timed out after 3 minutes, or the connection dropped). */
const NO_REPLY = 599

/** Tokens one answered call used. Thinking tokens bill as output, so they are counted in `outputTokens`. */
export interface GeminiUsage { /** Who answered; 'gemini' when not set. */ provider?: string; model: string; inputTokens: number; outputTokens: number }

export interface Gemini {
  /** Ask for JSON matching `schema`. `videos` are public YouTube URLs the model should watch. */
  json(prompt: string, schema: object, videos?: string[]): Promise<unknown>
  /** Token usage of answered calls since the last drain (each call reported once). */
  drainUsage?(): GeminiUsage[]
}

export function makeGemini(o: {
  apiKey: string
  model?: string
  fallbacks?: string[]
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  log?: (message: string) => void
}): Gemini {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)))
  const f = o.fetch ?? fetch
  const log = o.log ?? ((message: string) => console.warn(message))
  const models = [...new Set([o.model ?? DEFAULT_MODEL, ...(o.fallbacks ?? DEFAULT_FALLBACKS)])]
  /** Models that cannot answer for the rest of this client's life (daily limit used up, or unknown). */
  const gone = new Map<string, string>()
  let usage: GeminiUsage[] = []

  return {
    drainUsage() {
      const out = usage
      usage = []
      return out
    },
    async json(prompt, schema, videos = []) {
      const failures: string[] = []
      for (const model of models) {
        const known = gone.get(model)
        if (known) { failures.push(`${model}: ${known}`); continue }

        // A timeout or dropped connection becomes status 599, so the loop below moves to the next model.
        const send = () => f(URL, {
          method: 'POST',
          signal: AbortSignal.timeout(180000),
          headers: { 'content-type': 'application/json', 'x-goog-api-key': o.apiKey, 'api-revision': '2026-05-20' },
          body: JSON.stringify({
            model,
            input: [{ type: 'text', text: prompt }, ...videos.map((uri) => ({ type: 'video', uri }))],
            response_format: { type: 'text', mime_type: 'application/json', schema },
          }),
        }).catch((e: unknown) => new Response(JSON.stringify({ error: { message: e instanceof Error ? e.message : String(e) } }), { status: NO_REPLY }))
        let res = await send()
        let body: any = await res.json().catch(() => ({}))
        const usedUp = () => res.status === 429 && /per day/i.test(body.error?.message ?? '')
        // A model that didn't reply in time is not retried (that could take minutes); the next model is tried instead.
        for (const ms of RETRY_WAITS_MS) {
          if (!RETRYABLE.has(res.status) || usedUp() || res.status === NO_REPLY) break
          await sleep(ms)
          res = await send()
          body = await res.json().catch(() => ({}))
        }

        if (res.ok) {
          const u = body.usage ?? {}
          usage.push({
            model: String(body.model ?? model),
            inputTokens: Number(u.total_input_tokens ?? 0),
            outputTokens: Number(u.total_output_tokens ?? 0) + Number(u.total_thought_tokens ?? 0),
          })
          const text = extractJsonText(body)
          if (!text) throw new Error('Gemini returned no text')
          try { return JSON.parse(text) } catch { throw new Error('Gemini did not return valid JSON') }
        }
        const reason: string = body.error?.message ?? String(res.status)
        // Anything else (bad request, bad key) would fail the same way on every model.
        if (res.status !== 404 && res.status !== NO_REPLY && !RETRYABLE.has(res.status)) throw new Error(`Gemini request failed: ${reason}`)
        if (res.status === 404 || usedUp()) gone.set(model, reason)
        failures.push(`${model}: ${reason}`)
        log(`Gemini model ${model} unavailable: ${reason}`)
      }
      throw new Error(`Gemini request failed on every model. ${failures.join(' | ')}`)
    },
  }
}
