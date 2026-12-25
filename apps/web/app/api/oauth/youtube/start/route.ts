import { NextResponse } from 'next/server'
import { buildAuthUrl, newState } from '@shorts/accounts'
import { youtubeConfig } from '@/lib/accounts'
import { oauthHostCheck } from '@/lib/oauth-host'
import { publicUrl } from '@/lib/public-url'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const cfg = youtubeConfig()
  if (!cfg) return NextResponse.redirect(publicUrl('/?yt_error=' + encodeURIComponent('Google credentials are not configured'), req))
  // The session cookie is per address too, so linking must also start on the callback's address (sign in there first).
  const moved = oauthHostCheck(req, cfg.redirectUri, '/api/oauth/youtube/start')
  if (moved && 'error' in moved) return NextResponse.redirect(publicUrl('/?yt_error=' + encodeURIComponent(moved.error), req))
  if (moved) return NextResponse.redirect(moved.redirect)
  const state = newState()
  const res = NextResponse.redirect(buildAuthUrl(cfg, state))
  // CSRF protection: the callback must present the same value we set here.
  res.cookies.set('yt_oauth_state', state, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 600 })
  return res
}
