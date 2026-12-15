import { NextResponse } from 'next/server'
import { ReconnectNeeded, publicView, refreshYoutubeInfo } from '@shorts/accounts'
import { listAccounts, sharedDb } from '@shorts/db'
import { currentUserId, deps, redirectUri, youtubeConfig } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** Every connected account of the user with its own profile. `?refresh=1` re-reads channel stats from YouTube. */
export async function GET(req: Request) {
  const uid = await currentUserId()
  const cfg = youtubeConfig()
  const errors: Record<string, string> = {}
  if (cfg && new URL(req.url).searchParams.get('refresh')) {
    for (const a of await listAccounts(sharedDb(), uid)) {
      if (a.platform !== 'youtube' || a.status !== 'connected') continue
      try { await refreshYoutubeInfo(deps(cfg), a.id) } catch (e) {
        errors[a.id] = e instanceof ReconnectNeeded ? 'Access expired or was revoked. Please reconnect.' : 'Could not refresh stats.'
      }
    }
  }
  const accounts = (await listAccounts(sharedDb(), uid)).map((a) => ({
    ...publicView({ ...a, expiresAt: null, accessTokenEnc: null, refreshTokenEnc: null, info: a.info as never, linkedAt: a.linkedAt.toISOString() }),
    profile: { ...a.profile, embedding: undefined }, error: errors[a.id],
  }))
  return NextResponse.json({
    accounts,
    youtube: { configured: !!cfg, redirectUri: redirectUri() },
    instagram: { configured: false },
    providers: process.env.PROVIDERS === 'real' ? 'real' : 'fake',
  })
}
