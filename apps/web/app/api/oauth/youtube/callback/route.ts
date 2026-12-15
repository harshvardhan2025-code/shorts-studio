import { NextResponse } from 'next/server'
import { linkYoutube, sameState } from '@shorts/accounts'
import { currentUserId, deps, youtubeConfig } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const back = (q: Record<string, string>) => {
    // After a successful link, land on that account's profile page; errors go back to the home page.
    const dest = q.account ? `/accounts/${q.account}/profile?connected=1` : '/?' + new URLSearchParams(q)
    const res = NextResponse.redirect(new URL(dest, req.url))
    res.cookies.delete('yt_oauth_state')
    return res
  }
  const cfg = youtubeConfig()
  if (!cfg) return back({ yt_error: 'Google credentials are not configured' })
  if (url.searchParams.get('error')) return back({ yt_error: url.searchParams.get('error') === 'access_denied' ? 'You declined access on the Google screen.' : String(url.searchParams.get('error')) })

  const cookie = req.headers.get('cookie')?.match(/(?:^|;\s*)yt_oauth_state=([^;]+)/)?.[1]
  if (!sameState(cookie, url.searchParams.get('state') ?? undefined)) return back({ yt_error: 'Sign-in session expired or did not match. Please try again.' })
  const code = url.searchParams.get('code')
  if (!code) return back({ yt_error: 'Google did not send an authorisation code.' })

  try {
    const acct = await linkYoutube(code, await currentUserId(), deps(cfg))
    return back({ yt: 'connected', account: acct.id })
  } catch (e) {
    return back({ yt_error: (e instanceof Error ? e.message : String(e)).slice(0, 300) })
  }
}
