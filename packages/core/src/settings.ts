import { z } from 'zod'

/** Longest idea a user may type, in lines and characters. */
export const IDEA_MAX_LINES = 5
export const IDEA_MAX_CHARS = 600

/** Tidies an idea: trimmed lines, at most `IDEA_MAX_LINES` of them and `IDEA_MAX_CHARS` characters. */
export const tidyIdea = (s: string): string =>
  s.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, IDEA_MAX_LINES).join('\n').slice(0, IDEA_MAX_CHARS).trim()

/** Most shorts one run may make. */
export const MAX_SHORTS_PER_RUN = 10

/**
 * Everything a user may choose before a run, with a default for each. The same shape is used by a test run (no channel),
 * a channel run and a remake, so the settings screen and the API have one definition. Every field is optional on the way
 * in; `resolveSettings` fills what is missing.
 *
 * To add a setting: add it here with its default, make the backend read it, and add it to `docs`'s settings table.
 * Old saved settings stay valid because a missing field takes its default.
 */
/** The lengths a user can ask for, in seconds: 15 to 60 in steps of 15. Pro shorts are still held to PRO_MAX_SECONDS. */
export const LENGTH_MIN_S = 15
export const LENGTH_MAX_S = 60
export const LENGTH_CHOICE_STEP_S = 15
/** A chosen length is raised up to this, once, when the topic does not fit as full sentences (the script came out as headings). */
export const MAX_AUTO_LENGTH_S = 30

export const ShortSettingsSchema = z.object({
  /** How many shorts to make. One by default (until 23 Dec 2026: three); the user raises it in the run dialog. */
  n: z.number().int().min(1).max(MAX_SHORTS_PER_RUN).default(1),
  /** How many of them are Pro (a video clip per scene). Never more than `n`. */
  pro: z.number().int().min(0).max(MAX_SHORTS_PER_RUN).default(0),
  /** Test runs only: the trend niche to look in. Empty means whatever is popular. A channel's niche is its profile's. */
  niche: z.string().trim().max(60).default(''),
  /** Language of the script and the voice. */
  language: z.enum(['en', 'hi']).default('en'),
  /** Premium voices (ElevenLabs, picked per character). Off: base voices, cloned from our reference catalog. */
  premiumVoice: z.boolean().default(false),
  /** What the user wants discovery to look for: free text, up to 5 lines. Empty means no steer. */
  idea: z.string().max(4000).transform(tidyIdea).default(''),
  /** Discovery: `auto` runs start to finish; `ask` pauses when the topics are found so the user can change them or move on. */
  agentMode: z.enum(['auto', 'ask']).default('auto'),
  /**
   * Target length in seconds: 15, 30, 45 or 60 (until 23 Dec 2026: 10 to 30 in steps of 5; such a saved value now falls
   * back to automatic). 0 means automatic: Basic 20 to 60 s, Pro at most 20 s. A Pro short never goes over 20 s.
   */
  lengthS: z.union([z.literal(0), z.number().int().min(LENGTH_MIN_S).max(LENGTH_MAX_S).multipleOf(LENGTH_CHOICE_STEP_S)]).default(0),
  /** How the script sounds, in a few words. */
  tone: z.string().trim().min(1).max(60).default('friendly'),
  /** Who the script is for, in a few words. */
  audience: z.string().trim().min(1).max(120).default('everyone'),
})

export type ShortSettings = z.infer<typeof ShortSettingsSchema>
/** What a caller may send or store: any subset of the settings. */
export type ShortSettingsInput = Partial<ShortSettings>
/** Validates a partial object (unknown keys dropped). Missing keys stay missing, so they do not hide a lower layer. */
export const ShortSettingsInputSchema = ShortSettingsSchema.partial()

export const DEFAULT_SETTINGS: ShortSettings = ShortSettingsSchema.parse({})

/**
 * Combines layers, lowest priority first (for example: channel profile, channel defaults, this run's choices). A field
 * takes the last layer that has a valid value for it; an invalid or missing one falls through to the layer below and
 * finally to the default, so a damaged saved value can never block a run. `pro` is held to `n`.
 */
export function resolveSettings(...layers: (ShortSettingsInput | null | undefined)[]): ShortSettings {
  const out: Record<string, unknown> = {}
  for (const [key, schema] of Object.entries(ShortSettingsSchema.shape)) {
    for (const layer of [...layers].reverse()) {
      const value = (layer as Record<string, unknown> | null | undefined)?.[key]
      if (value === undefined || value === null) continue
      const ok = schema.safeParse(value)
      if (ok.success) { out[key] = ok.data; break }
    }
  }
  const s = ShortSettingsSchema.parse(out)
  return { ...s, pro: Math.min(s.pro, s.n) }
}

/** The settings a channel's profile already implies: its language, tone, audience and shorts per run. Blank fields add nothing. */
export function settingsFromProfile(p: { language?: string; tone?: string; audience?: string; shortsPerRun?: number }): ShortSettingsInput {
  const text = (v: string | undefined) => (v?.trim() ? v.trim() : undefined)
  return {
    language: p.language === 'hi' ? 'hi' : p.language === 'en' ? 'en' : undefined,
    tone: text(p.tone), audience: text(p.audience),
    n: p.shortsPerRun ? Math.min(MAX_SHORTS_PER_RUN, Math.max(1, Math.trunc(p.shortsPerRun))) : undefined,
  }
}
