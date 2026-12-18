import { NextResponse } from 'next/server'
import { z } from 'zod'
import { addCredits, creditBalance, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** Credits can be added for free on a developer machine, or on a server that sets TEST_CREDITS=on. Never by default there. */
export const testCreditsOn = () => process.env.NODE_ENV !== 'production' || process.env.TEST_CREDITS === 'on'

/** Test credits only: no payment is taken (docs/DEFERRED.md). */
export async function POST(req: Request) {
  if (!testCreditsOn()) return NextResponse.json({ error: 'Buying credits is not available yet.' }, { status: 403 })
  const body = z.object({ amount: z.number().int().min(1).max(500).default(10) }).safeParse(await req.json().catch(() => ({})))
  if (!body.success) return NextResponse.json({ error: 'Add between 1 and 500 credits at a time.' }, { status: 400 })
  const uid = await currentUserId()
  await addCredits(sharedDb(), uid, body.data.amount * 1_000_000, 'top_up')
  return NextResponse.json({ balanceMicros: await creditBalance(sharedDb(), uid) })
}
