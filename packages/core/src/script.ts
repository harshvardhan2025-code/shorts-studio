import { z } from 'zod'

/** The voice id the pipeline sends to the voice provider to ask for the user's own cloned voice. */
export const MY_VOICE_ID = 'my-voice'

/** A character that appears in the story. `look` is copied word for word into every picture prompt it appears in. */
/** How a character sounds: used to pick the closest voice from the voice catalog. A value we do not know gets a safe default. */
export const VoiceSpecSchema = z.object({
  gender: z.enum(['male', 'female']).catch('male'),
  age: z.enum(['child', 'young', 'adult', 'elder']).catch('adult'),
  /** A few words, for example "deep, gruff" or "playful, high". Optional. */
  tone: z.string().max(60).optional().catch(undefined),
})
export type VoiceSpec = z.infer<typeof VoiceSpecSchema>

export const CharacterSchema = z.object({ name: z.string().min(1), look: z.string().min(1), voice: VoiceSpecSchema.optional().catch(undefined) })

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
  /** Who says this beat, a name from `characters`. Left out, the narrator says it. Beat 1 (with the hook) is a character's only when `delivery` is dialogue or mixed. */
  speaker: z.string().optional(),
  /** The creator's own cloned voice reads this beat. Only set when the creator said where to use their voice. */
  ownVoice: z.boolean().optional(),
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
  /**
   * How the writer chose to tell this topic: one narrator, the characters in their own words, or both. Older scripts have none
   * and are treated as narrated (the narrator says scene 1 and any beat without a speaker).
   */
  delivery: z.enum(['narrated', 'dialogue', 'mixed']).optional(),
  /** The look of every picture or clip of this short, chosen by the writer for the topic and audience (6 to 15 words). Older scripts have none. */
  style: z.string().trim().max(200).optional(),
  /** Everyone who appears, each with one fixed look. Older scripts have none. */
  characters: z.array(CharacterSchema).max(5).optional(),
  /**
   * How long each scene plays in the video, in seconds, in scene order (scene 1 is the hook and beat 1). Set by the
   * pipeline after voicing, since the voice decides each scene's length; the writer never sets it. Older scripts have none.
   */
  sceneSeconds: z.array(z.number().nonnegative()).optional(),
  /**
   * The length in seconds this script was written for, when the pipeline raised the user's length because the topic did not
   * fit as full sentences (see `lengthPlan`). Set by the pipeline, never by the writer; missing when the chosen length was kept.
   */
  targetS: z.number().int().positive().optional(),
})

/** A Pro short (at most 20 s) or a chosen length (10 to 30 s) has 2 to 8 beats instead of 5 to 8: a 10 s short is the hook and 2 sentences. */
export const ProScriptSchema = ScriptSchema.extend({ beats: z.array(BeatSchema).min(2).max(8) })

/** A reader's verdict on whether a script is easy to follow when heard once. `problems` say what to fix. */
export const ClaritySchema = z.object({ clear: z.boolean(), problems: z.array(z.string()).max(5).default([]) })
export type Clarity = z.infer<typeof ClaritySchema>

/** A viewer who saw only the script: what they think it is about, and whether the hook's question or promise was answered. */
export const SummarySchema = z.object({ summary: z.string(), hookAnswered: z.boolean() })
/** Whether that summary has the same subject and point as the topic was meant to have. `gap` is what the viewer would miss. */
export const MatchSchema = z.object({ match: z.boolean(), gap: z.string().default('') })

export type Script = z.infer<typeof ScriptSchema>
export type Beat = z.infer<typeof BeatSchema>
export type Shot = z.infer<typeof ShotSchema>
export type Character = z.infer<typeof CharacterSchema>

/** Whitespace-separated word count; works for Devanagari because it never counts bytes. */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}
