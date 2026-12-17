import { NextResponse } from 'next/server'
import { z } from 'zod'
import { setNotifyPrefs, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

export async function PUT(req: Request) {
  const body = z.object({ ready: z.boolean(), posted: z.boolean() }).safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid settings.' }, { status: 400 })
  await setNotifyPrefs(sharedDb(), await currentUserId(), body.data)
  return NextResponse.json({ ok: true })
}
