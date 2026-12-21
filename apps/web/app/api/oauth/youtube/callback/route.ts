import { NextResponse } from 'next/server'
import { googleIdentity, linkYoutube, sameState } from '@shorts/accounts'
import { adoptTestWork, createSession, grantFreeCredit, grantSignupCredit, notify, sharedDb, signInGoogle } from '@shorts/db'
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
      const who = await googleIdentity(cfg, code)
      const user = await signInGoogle(db, who, process.env.LOCAL_USER_EMAIL ?? 'local@dev')
      // 1 free credit at sign-up, once per Google account: the home page then shows the "You got 1 free credit" popup.
      const gift = await grantSignupCredit(db, user.id, who.sub)
      const res = go(gift ? '/?welcome=1' : '/')
      res.cookies.set(SESSION_COOKIE, await createSession(db, user.id), sessionCookie)
      return res
    }
    const user = await findUser()
    if (!user) return go('/welcome')
    const acct = await linkYoutube(code, user.id, deps(cfg))
    const gift = await grantFreeCredit(db, user.id, 'youtube', acct.externalId)
    // Test shorts made before this link move to the channel's Ready tray.
    const moved = await adoptTestWork(db, user.id, acct.id)
    if (moved.shorts > 0) {
      await notify(db, user.id, {
        kind: 'ready', title: `${moved.shorts} test ${moved.shorts === 1 ? 'short moved' : 'shorts moved'} to ${acct.title}`, detail: 'They are in the Ready tray, ready to schedule or post.',
        actionLabel: 'Open shorts', href: `/accounts/${acct.id}/shorts`, dedupeKey: `adopt:${acct.id}`,
      })
    }
    return go(gift ? `/?gift=${acct.id}` : `/accounts/${acct.id}/profile?connected=1`)
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e))
  }
}
