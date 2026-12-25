import { z } from 'zod'
import { KIND_MEANING, TOPIC_KINDS, formatsFor } from '@shorts/core'
import { DATA_NOTICE, DISCOVERY } from '@shorts/prompts'
import type { Gemini } from './gemini'
import type { Brain } from './types'

// The prompt text lives in packages/prompts (src/discovery.ts). Change one there, then update ARCHITECTURE.md.
export const PROMPTS = DISCOVERY

const rules = DATA_NOTICE
/** The formats a run may use, each with its meaning, as the model sees them. */
const allowed = (p: Parameters<typeof formatsFor>[0] & { formats?: (typeof TOPIC_KINDS)[number][] }) =>
  Object.fromEntries((p.formats?.length ? p.formats : formatsFor(p)).map((k) => [k, KIND_MEANING[k]]))
const str = { type: 'string' }
const arr = (items: object) => ({ type: 'array', items })
const obj = (properties: Record<string, object>) => ({ type: 'object', properties, required: Object.keys(properties) })

export function geminiBrain(gemini: Gemini): Brain {
  async function ask<T>(prompt: string, data: unknown, schema: object, shape: z.ZodType<T, z.ZodTypeDef, unknown>, videos?: string[]): Promise<T> {
    const raw = await gemini.json(data === null ? prompt : `${prompt}\n\n${rules}${JSON.stringify(data)}`, schema, videos)
    return shape.parse(raw)
  }
  const ids = z.array(z.string()).default([])
  return {
    async terms(profile, popularNow) {
      return (await ask(profile.open ? PROMPTS.termsOpen : PROMPTS.terms, { profile, allowedFormats: allowed(profile), ...(profile.open ? { popularNow } : {}) }, obj({ terms: arr(str) }), z.object({ terms: z.array(z.string()) }))).terms
    },
    async names(videos, niche) {
      return (await ask(PROMPTS.names, niche ? { niche, videos } : videos, obj({ names: arr(obj({ name: str, videoIds: arr(str) })) }),
        z.object({ names: z.array(z.object({ name: z.string(), videoIds: ids })) }))).names
    },
    async group(input) {
      const kinds = input.profile.formats?.length ? input.profile.formats : formatsFor(input.profile)
      const schema = obj({
        topics: arr(obj({
          title: str, angle: str, hook: str, fit: { type: 'string', enum: ['high', 'medium', 'low'] }, fitReason: str,
          kind: { type: 'string', enum: [...kinds] }, timely: { type: ['string', 'null'] }, videoIds: arr(str), newsIds: arr(str), aboutIdea: { type: 'boolean' },
        })),
      })
      const shape = z.object({
        topics: z.array(z.object({
          title: z.string(), angle: z.string(), hook: z.string(), fit: z.enum(['high', 'medium', 'low']).catch('medium'), fitReason: z.string(),
          kind: z.enum(TOPIC_KINDS).catch(kinds[0]!), timely: z.string().nullable().default(null), videoIds: ids, newsIds: ids,
          aboutIdea: z.boolean().catch(false).default(false),
        })),
      })
      return (await ask(input.profile.open ? PROMPTS.groupOpen : PROMPTS.group, { profile: input.profile, allowedFormats: allowed(input.profile), trends: input.trends, headlines: input.headlines ?? [], alreadyMade: input.done, videos: input.videos }, schema, shape)).topics
    },
    async pattern(urls) {
      return (await ask(PROMPTS.pattern, null, obj({ pattern: str }), z.object({ pattern: z.string() }), urls)).pattern
    },
  }
}
