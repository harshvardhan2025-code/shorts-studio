import { NextResponse } from 'next/server'
import { destroySession, sharedDb } from '@shorts/db'
import { dbReady } from '@/lib/ready'
import { SESSION_COOKIE, forgetSession, sessionToken } from '@/lib/session'

export const dynamic = 'force-dynamic'

export async function POST() {
  const token = await sessionToken()
  if (token) { forgetSession(token); await dbReady(); await destroySession(sharedDb(), token) }
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
