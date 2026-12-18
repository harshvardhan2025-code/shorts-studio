import { NextResponse } from 'next/server'
import { ReconnectNeeded, fetchRecentUploadTitles, getYoutubeAccessToken } from '@shorts/accounts'
import { applyAutofill, sharedDb } from '@shorts/db'
import { suggestProfile } from '@shorts/pipeline'
import { deps, ownedAccount, youtubeConfig } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** Fill the account's empty profile fields from its channel. Never overwrites what the user typed. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  const cfg = youtubeConfig()
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (account.platform !== 'youtube' || !cfg) return NextResponse.json({ error: 'Autofill is only available for connected YouTube channels.' }, { status: 409 })
  try {
    const token = await getYoutubeAccessToken(deps(cfg), account.id)
    const recentTitles = await fetchRecentUploadTitles(token)
    const info = account.info as { description?: string }
    // No LLM yet (the placeholder one would invent values), so only the name and language are filled.
    const s = await suggestProfile({ title: account.title, description: info.description, recentTitles })
    const profile = await applyAutofill(sharedDb(), account.id, { name: s.name, niche: s.niche, audience: s.audience, tone: s.tone, language: s.language })
    return NextResponse.json({ profile: { ...profile, embedding: undefined }, note: s.note })
  } catch (e) {
    const reconnect = e instanceof ReconnectNeeded
    return NextResponse.json({ error: reconnect ? 'YouTube access expired. Please reconnect.' : 'Could not read the channel.' }, { status: reconnect ? 401 : 502 })
  }
}
