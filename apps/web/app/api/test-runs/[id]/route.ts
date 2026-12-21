import { NextResponse } from 'next/server'
import { currentUserId } from '@/lib/accounts'
import { runView } from '@/lib/runs'

export const dynamic = 'force-dynamic'

/** One of the user's test runs. Polled while the run works. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const view = await runView({ userId: await currentUserId() }, (await ctx.params).id)
  return view ? NextResponse.json(view) : NextResponse.json({ error: 'not found' }, { status: 404 })
}
