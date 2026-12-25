import { NextResponse } from 'next/server'
import { z } from 'zod'
import { currentUserId } from '@/lib/accounts'
import { testKey } from '@/lib/runner'
import { decideRun, getRun, setRunMode } from '@/lib/store'
import { HUMAN_MODE } from '@shorts/core/flags'

export const dynamic = 'force-dynamic'

const Body = z.object({
  /** Switch the run between Auto and Ask. Auto while it waits continues with the topics it chose. */
  mode: z.enum(['auto', 'ask']).optional(),
  /** The topics to make, after the user changed them or chose to move on. An empty list stops the run. */
  topicIds: z.array(z.string().max(40)).max(20).optional(),
}).refine((b) => b.mode !== undefined || b.topicIds !== undefined)

/** The user's choice for a test run: its mode, and what to do with the topics it found. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Send a mode, topicIds, or both.' }, { status: 400 })
  if (!HUMAN_MODE) return NextResponse.json({ error: 'Ask me mode is locked for now.' }, { status: 403 })
  const id = (await ctx.params).id
  const run = getRun(id)
  if (!run || run.accountId !== testKey(await currentUserId())) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const { mode, topicIds } = parsed.data
  if (mode && !setRunMode(id, mode)) return NextResponse.json({ error: 'This run has finished.' }, { status: 409 })
  if (topicIds && !decideRun(id, topicIds)) return NextResponse.json({ error: 'This run is not waiting for you.' }, { status: 409 })
  return NextResponse.json({ ok: true })
}
