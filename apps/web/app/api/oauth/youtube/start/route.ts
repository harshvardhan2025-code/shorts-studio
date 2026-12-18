import { NextResponse } from 'next/server'
import { buildAuthUrl, newState } from '@shorts/accounts'
import { youtubeConfig } from '@/lib/accounts'
import { publicUrl } from '@/lib/public-url'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const cfg = youtubeConfig()
  if (!cfg) return NextResponse.redirect(publicUrl('/?yt_error=' + encodeURIComponent('Google credentials are not configured'), req))
  const state = newState()
  const res = NextResponse.redirect(buildAuthUrl(cfg, state))
  // CSRF protection: the callback must present the same value we set here.
  res.cookies.set('yt_oauth_state', state, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 600 })
  return res
}
