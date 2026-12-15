import { z } from 'zod'
import type { LLM } from '@shorts/providers'

export interface ChannelSignals { title: string; description?: string; recentTitles: string[] }
export interface ProfileSuggestion {
  name: string
  niche?: string
  audience?: string
  tone?: string
  language?: 'en' | 'hi'
  /** What the suggestion was built from, so the UI can say so honestly. */
  source: 'channel' | 'channel+ai'
  note?: string
}

const FillSchema = z.object({
  niche: z.string().optional(), audience: z.string().optional(), tone: z.string().optional(), language: z.enum(['en', 'hi']).optional(),
})

const DEVANAGARI = /[\u0900-\u097F]/g

/** Hindi if a real share of the visible letters are Devanagari. Cheap, free and good enough. */
export function detectLanguage(texts: string[]): 'en' | 'hi' | undefined {
  const all = texts.join(' ')
  const letters = all.match(/\p{L}/gu)?.length ?? 0
  if (letters < 10) return undefined
  return (all.match(DEVANAGARI)?.length ?? 0) / letters > 0.3 ? 'hi' : 'en'
}

/**
 * Prefill the channel profile from a connected YouTube channel.
 * The name and language come straight from the channel. Niche, audience and tone need an LLM and enough
 * content to read; a brand-new channel with no description or videos gets the name only, never invented values.
 */
export async function suggestProfile(c: ChannelSignals, llm?: LLM): Promise<ProfileSuggestion> {
  const out: ProfileSuggestion = { name: c.title.trim(), source: 'channel' }
  const lang = detectLanguage([c.title, c.description ?? '', ...c.recentTitles])
  if (lang) out.language = lang

  const hasContent = !!c.description?.trim() || c.recentTitles.length > 0
  if (!hasContent) { out.note = 'This channel has no description or videos yet, so only the name was filled in.'; return out }
  if (!llm) { out.note = 'Niche, audience and tone are filled automatically once an AI key is configured.'; return out }

  const { data } = await llm.json({
    task: 'fill', model: 'fast', schema: FillSchema,
    system: 'From a YouTube channel, infer a short niche (2-5 words), the target audience, and the tone of voice. Use only what the text supports.',
    prompt: JSON.stringify({ title: c.title, description: c.description, recentVideoTitles: c.recentTitles }),
  })
  return { ...out, niche: data.niche, audience: data.audience, tone: data.tone, language: data.language ?? out.language, source: 'channel+ai' }
}
