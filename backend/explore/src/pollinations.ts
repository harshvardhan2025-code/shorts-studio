import { extractJsonText, type Gemini, type GeminiUsage } from './gemini'

/**
 * The same text client as Gemini's, answered by Pollinations' chat API (OpenAI compatible). Only free-credit models
 * are listed. These cannot watch YouTube videos, so a call with videos is refused and the story-pattern step is skipped.
 */
export const POLLINATIONS_MODEL = 'openai/gpt-6-luna'
export const POLLINATIONS_FALLBACKS = ['openai/gpt-5.4-nano', 'z-ai/glm-5.3-flash']
const URL = 'https://gen.pollinations.ai/v1/chat/completions'
/** Busy or rate-limited replies are retried once after this wait, then the next model is tried. */
const RETRY_WAIT_MS = 5000
const RETRYABLE = new Set([429, 500, 502, 503, 504])
const NO_REPLY = 599

export function makePollinationsText(o: {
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
  const models = [...new Set([o.model ?? POLLINATIONS_MODEL, ...(o.fallbacks ?? POLLINATIONS_FALLBACKS)])]
  let usage: GeminiUsage[] = []

  return {
    drainUsage() {
      const out = usage
      usage = []
      return out
    },
    async json(prompt, schema, videos = []) {
      if (videos.length) throw new Error('the text model in use cannot watch videos')
      const failures: string[] = []
      for (const model of models) {
        const send = () => f(URL, {
          method: 'POST',
          signal: AbortSignal.timeout(90000),
          headers: { 'content-type': 'application/json', authorization: `Bearer ${o.apiKey}` },
          body: JSON.stringify({
            model,
            // The schema is also written into the prompt, for models that do not enforce response_format.
            messages: [{ role: 'user', content: `${prompt}\n\nReply with JSON only, matching this JSON schema:\n${JSON.stringify(schema)}` }],
            response_format: { type: 'json_schema', json_schema: { name: 'reply', schema } },
          }),
        }).catch((e: unknown) => new Response(JSON.stringify({ error: { message: e instanceof Error ? e.message : String(e) } }), { status: NO_REPLY }))
        let res = await send()
        if (RETRYABLE.has(res.status)) { await sleep(RETRY_WAIT_MS); res = await send() }
        const body: any = await res.json().catch(() => ({}))

        if (res.ok) {
          usage.push({
            provider: 'pollinations', model,
            inputTokens: Number(body.usage?.prompt_tokens ?? 0), outputTokens: Number(body.usage?.completion_tokens ?? 0),
          })
          const text = extractJsonText({ output_text: body.choices?.[0]?.message?.content ?? '' })
          try { return JSON.parse(text) } catch {
            failures.push(`${model}: reply was not valid JSON`)
            continue
          }
        }
        const reason = String(body.error?.message ?? res.status)
        // A bad key or an empty balance fails the same way on every model.
        if (res.status === 401 || res.status === 403) throw new Error(`Pollinations request failed: ${reason}`)
        failures.push(`${model}: ${reason}`)
        log(`Pollinations model ${model} unavailable: ${reason}`)
      }
      throw new Error(`Pollinations request failed on every model. ${failures.join(' | ')}`)
    },
  }
}
