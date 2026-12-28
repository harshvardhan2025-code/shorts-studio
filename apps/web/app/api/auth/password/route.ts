import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSession, grantFreeCredit, normalizeEmail, sharedDb, signInPassword, signUpPassword } from '@shorts/db'
import { dbReady } from '@/lib/ready'
import { SESSION_COOKIE, sessionCookie } from '@/lib/session'

export const dynamic = 'force-dynamic'

const Body = z.object({
  mode: z.enum(['signup', 'login']), email: z.string().max(254), password: z.string().max(200), name: z.string().max(80).optional(),
})

/** Failed attempts per address and email in the last 10 minutes. In memory: it resets on restart and is per server process. */
const failures = new Map<string, number[]>()
const WINDOW_MS = 600_000, MAX_FAILS = 8
const recent = (key: string) => (failures.get(key) ?? []).filter((t) => t > Date.now() - WINDOW_MS)
const noteFail = (key: string) => { if (failures.size > 5000) failures.clear(); failures.set(key, [...recent(key), Date.now()]) }

/** Email + password sign-up and log-in. Sets the same session cookie as Google sign-in. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Enter your email and password.' }, { status: 400 })
  const { mode, email, password, name } = parsed.data
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local'
  const keys = [`ip:${ip}`, `email:${email.trim().toLowerCase()}`]
  if (keys.some((k) => recent(k).length >= MAX_FAILS)) return NextResponse.json({ error: 'Too many attempts. Wait a few minutes and try again.' }, { status: 429 })

  await dbReady()
  const db = sharedDb()
  const r = mode === 'signup' ? await signUpPassword(db, { email, password, name }) : await signInPassword(db, { email, password })
  if (!r.ok) {
    keys.forEach(noteFail)
    return NextResponse.json({ error: r.error }, { status: mode === 'signup' ? 400 : 401 })
  }
  // 1 free credit at sign-up, like Google. Emails are not verified yet, so this is a known farming risk (docs/DEFERRED.md).
  const gift = mode === 'signup' && (await grantFreeCredit(db, r.user.id, 'youtube', `email:${normalizeEmail(email)}`, 'free_signup'))
  const res = NextResponse.json({ ok: true, next: gift ? '/?welcome=1' : '/' })
  res.cookies.set(SESSION_COOKIE, await createSession(db, r.user.id), sessionCookie)
  return res
}
