import { NextResponse } from 'next/server'
import { creditBalance, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'
import { basicEstimateUsd, basicWrapper } from '@/lib/video'

export const dynamic = 'force-dynamic'

/** Balance, and whether shorts will be real Basic videos (with the rough cost per short), for the Pipeline page. */
export async function GET() {
  const uid = await currentUserId()
  const basic = !!(await basicWrapper(!!process.env.GEMINI_API_KEY && process.env.DISCOVERY !== 'off'))
  return NextResponse.json({ balanceMicros: await creditBalance(sharedDb(), uid), basic, perShortUsd: basic ? basicEstimateUsd() : 0 })
}
