import { NextResponse } from 'next/server'
import { googleIdentity, linkYoutube, sameState } from '@shorts/accounts'
import { createSession, grantFreeCredit, sharedDb, signInGoogle } from '@shorts/db'
import { deps, youtubeConfig } from '@/lib/accounts'
import { dbReady } from '@/lib/ready'
import { publicUrl } from '@/lib/public-url'
import { SESSION_COOKIE, findUser, sessionCookie } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** Where Google sends the person back, for both sign-in and channel linking. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const state = url.searchParams.get('state') ?? undefined
  const login = !!state?.startsWith('login.')
  const go = (path: string) => {
    const res = NextResponse.redirect(publicUrl(path, req))
    res.cookies.delete('yt_oauth_state')
    return res
  }
  const fail = (message: string) => go(`${login ? '/welcome?error=' : '/?yt_error='}${encodeURIComponent(message.slice(0, 300))}`)

  const cfg = youtubeConfig()
  if (!cfg) return fail('Google credentials are not configured')
  if (url.searchParams.get('error')) return fail(url.searchParams.get('error') === 'access_denied' ? 'You declined access on the Google screen.' : String(url.searchParams.get('error')))
  const cookie = req.headers.get('cookie')?.match(/(?:^|;\s*)yt_oauth_state=([^;]+)/)?.[1]
  if (!sameState(cookie, state)) return fail('Sign-in session expired or did not match. Please try again.')
  const code = url.searchParams.get('code')
  if (!code) return fail('Google did not send an authorisation code.')

  try {
    await dbReady()
    const db = sharedDb()
    if (login) {
      const user = await signInGoogle(db, await googleIdentity(cfg, code), process.env.LOCAL_USER_EMAIL ?? 'local@dev')
      const res = go('/')
      res.cookies.set(SESSION_COOKIE, await createSession(db, user.id), sessionCookie)
      return res
    }
    const user = await findUser()
    if (!user) return go('/welcome')
    const acct = await linkYoutube(code, user.id, deps(cfg))
    const gift = await grantFreeCredit(db, user.id, 'youtube', acct.externalId)
    return go(gift ? `/?gift=${acct.id}` : `/accounts/${acct.id}/profile?connected=1`)
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e))
  }
}
