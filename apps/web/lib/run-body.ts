import { z } from 'zod'
import { ShortSettingsInputSchema, type ShortSettingsInput } from '@shorts/core'

/**
 * What a run request may carry: any of the settings, either inside `settings` or (as the run dialog sent them before
 * settings existed) at the top. Inside `settings` wins. Everything is optional; missing values take the channel's
 * defaults, then the global ones.
 */
export const RunBody = z.object({
  settings: ShortSettingsInputSchema.optional(),
  n: ShortSettingsInputSchema.shape.n, pro: ShortSettingsInputSchema.shape.pro,
  niche: z.enum(['', 'Food', 'Tech', 'Comedy', 'Money', 'Fitness']).optional(), language: ShortSettingsInputSchema.shape.language,
})

export function settingsOf(b: z.infer<typeof RunBody>): ShortSettingsInput {
  const legacy: ShortSettingsInput = {}
  if (b.n !== undefined) legacy.n = b.n
  if (b.pro !== undefined) legacy.pro = b.pro
  if (b.niche !== undefined) legacy.niche = b.niche
  if (b.language !== undefined) legacy.language = b.language
  return { ...legacy, ...b.settings }
}
