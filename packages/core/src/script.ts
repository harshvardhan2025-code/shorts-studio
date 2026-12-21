import { z } from 'zod'

/** A character that appears in the story. `look` is copied word for word into every picture prompt it appears in. */
export const CharacterSchema = z.object({ name: z.string().min(1), look: z.string().min(1) })

/** How the picture is framed and where the camera moves. A model that returns a value we do not know gets a safe default. */
export const ShotSchema = z.object({
  framing: z.enum(['wide', 'medium', 'close']).catch('medium'),
  camera: z.enum(['push_in', 'pull_out', 'pan_left', 'pan_right']).catch('push_in'),
  /** Where the subject is in the picture, 0 to 1 from the top-left. The camera aims here. */
  focus: z.object({ x: z.number().min(0).max(1).catch(0.5), y: z.number().min(0).max(1).catch(0.5) }).catch({ x: 0.5, y: 0.5 }),
}).catch({ framing: 'medium', camera: 'push_in', focus: { x: 0.5, y: 0.5 } })

export const BeatSchema = z.object({
  text: z.string().min(1),
  visual: z.object({
    kind: z.enum(['stock', 'ai']),
    query: z.string().min(1),
    prompt: z.string().optional(),
  }),
  onScreen: z.string().optional(),
  /** Names (from `characters`) of who is in this picture. */
  characters: z.array(z.string()).optional(),
  shot: ShotSchema.optional(),
  /** The big moment of the story: gets a hit sound. At most one beat should set it. */
  impact: z.boolean().optional(),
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
  /** Everyone who appears, each with one fixed look. Older scripts have none. */
  characters: z.array(CharacterSchema).max(5).optional(),
})

/** A Pro short is at most 20 s, so its script has 3 to 8 beats instead of 5 to 8. */
export const ProScriptSchema = ScriptSchema.extend({ beats: z.array(BeatSchema).min(3).max(8) })

export type Script = z.infer<typeof ScriptSchema>
export type Beat = z.infer<typeof BeatSchema>
export type Shot = z.infer<typeof ShotSchema>
export type Character = z.infer<typeof CharacterSchema>

/** Whitespace-separated word count; works for Devanagari because it never counts bytes. */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}
