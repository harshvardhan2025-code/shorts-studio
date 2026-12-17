import { NextResponse } from 'next/server'
import { addCredits, creditBalance, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** Prototype only: adds 5 test credits ($5). Real purchases are deferred (docs/DEFERRED.md). */
export async function POST() {
  const uid = await currentUserId()
  await addCredits(sharedDb(), uid, 5_000_000, 'top_up')
  return NextResponse.json({ balanceMicros: await creditBalance(sharedDb(), uid) })
}
