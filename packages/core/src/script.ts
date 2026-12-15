import { z } from 'zod'

export const BeatSchema = z.object({
  text: z.string().min(1),
  visual: z.object({
    kind: z.enum(['stock', 'ai']),
    query: z.string().min(1),
    prompt: z.string().optional(),
  }),
  onScreen: z.string().optional(),
})

export const ScriptSchema = z.object({
  hook: z.string().min(1),
  beats: z.array(BeatSchema).min(5).max(8),
  cta: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  caption: z.string(),
  hashtags: z.array(z.string()),
  language: z.enum(['en', 'hi']),
})

export type Script = z.infer<typeof ScriptSchema>
export type Beat = z.infer<typeof BeatSchema>

/** Whitespace-separated word count; works for Devanagari because it never counts bytes. */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}
