import { NextResponse } from 'next/server'
import { buildLoginUrl, newState } from '@shorts/accounts'
import { youtubeConfig } from '@/lib/accounts'
import { oauthHostCheck } from '@/lib/oauth-host'
import { publicUrl } from '@/lib/public-url'

export const dynamic = 'force-dynamic'

/**
 * Sign in with Google. It comes back to the same redirect address as channel linking (already registered in Google
 * Cloud); the "login." prefix on the state tells the two apart.
 */
export async function GET(req: Request) {
  const cfg = youtubeConfig()
  if (!cfg) return NextResponse.redirect(publicUrl('/welcome?error=' + encodeURIComponent('Google sign-in is not set up on this server.'), req))
  const moved = oauthHostCheck(req, cfg.redirectUri, '/api/auth/google/start')
  if (moved && 'error' in moved) return NextResponse.redirect(publicUrl('/welcome?error=' + encodeURIComponent(moved.error), req))
  if (moved) return NextResponse.redirect(moved.redirect)
  const state = `login.${newState()}`
  const res = NextResponse.redirect(buildLoginUrl(cfg, state))
  res.cookies.set('yt_oauth_state', state, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 600 })
  return res
}
