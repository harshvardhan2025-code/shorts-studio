import { NextResponse } from 'next/server'
import { runUsage, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** One run's spend per short and step. Only the current user's usage is returned. */
export async function GET(_req: Request, ctx: { params: Promise<{ runId: string }> }) {
  const { runId } = await ctx.params
  return NextResponse.json(await runUsage(sharedDb(), await currentUserId(), runId))
}
