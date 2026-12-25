import { NextResponse } from 'next/server'
import { DEFAULT_SETTINGS } from '@shorts/core'
import { getLastSettings, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'
import { lastSettingsOf } from '@/lib/settings'
import { premiumVoiceAvailable, premiumVoiceExtraUsd } from '@/lib/video'

export const dynamic = 'force-dynamic'

/** What a new test run's form starts from: the user's last choices on top of the defaults. */
export async function GET() {
  const uid = await currentUserId()
  return NextResponse.json({ settings: await lastSettingsOf(uid), last: await getLastSettings(sharedDb(), uid), defaults: DEFAULT_SETTINGS, premiumVoice: { available: premiumVoiceAvailable(), extraUsd: premiumVoiceExtraUsd() } })
}
