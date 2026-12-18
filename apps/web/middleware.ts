import { NextResponse, type NextRequest } from 'next/server'
import { publicUrl } from './lib/public-url'

/**
 * First gate only: no session cookie means no app. The cookie itself is checked against the database by
 * `currentUser()` in every page and route. Also refuses writes sent from another site.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.headers.get('origin')
    if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({ error: 'Request from another site was refused.' }, { status: 403 })
  }
  const open = pathname === '/welcome' || pathname === '/api/health' || pathname.startsWith('/api/auth/') || pathname === '/api/oauth/youtube/callback'
  if (open || req.cookies.has('ss_session')) return NextResponse.next()
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  return NextResponse.redirect(publicUrl('/welcome', req))
}

export const config = { matcher: ['/((?!_next/|favicon.ico).*)'] }
