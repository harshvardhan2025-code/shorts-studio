import { getLastSettings, sharedDb, type AccountWithProfile } from '@shorts/db'
import { resolveSettings, settingsFromProfile, type ShortSettings, type ShortSettingsInput } from '@shorts/core'

/**
 * The settings of a channel run: what the profile implies, then the channel's saved defaults, then what this run asks
 * for. Later wins, field by field; anything missing or invalid falls through to the layer below.
 */
export const channelSettings = (account: AccountWithProfile, input: ShortSettingsInput = {}): ShortSettings =>
  resolveSettings(settingsFromProfile(account.profile), account.profile.defaultSettings, input)

/** The settings of a test run (no channel): the defaults and what this run asks for. */
export const testSettings = (input: ShortSettingsInput = {}): ShortSettings => resolveSettings(input)

/** The channel as Explore sees it, with the run's language, tone and audience applied. The saved profile is not changed. */
export const withSettings = (account: AccountWithProfile, s: ShortSettings): AccountWithProfile =>
  ({ ...account, profile: { ...account.profile, language: s.language, tone: s.tone, audience: s.audience } })

/** What a user chose last time, as a full set of settings, to start a new run's form from. */
export async function lastSettingsOf(uid: string): Promise<ShortSettings> {
  return resolveSettings(await getLastSettings(sharedDb(), uid))
}
