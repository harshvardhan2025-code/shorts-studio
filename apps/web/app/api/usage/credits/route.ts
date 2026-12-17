import { NextResponse } from 'next/server'
import { z } from 'zod'
import { addCredits, creditBalance, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** Test credits only: no payment is taken (docs/DEFERRED.md). */
export async function POST(req: Request) {
  const body = z.object({ amount: z.number().int().min(1).max(500).default(10) }).safeParse(await req.json().catch(() => ({})))
  if (!body.success) return NextResponse.json({ error: 'Add between 1 and 500 credits at a time.' }, { status: 400 })
  const uid = await currentUserId()
  await addCredits(sharedDb(), uid, body.data.amount * 1_000_000, 'top_up')
  return NextResponse.json({ balanceMicros: await creditBalance(sharedDb(), uid) })
}
