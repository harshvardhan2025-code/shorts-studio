import { NextResponse } from 'next/server'
import { z } from 'zod'
import { currentUserId } from '@/lib/accounts'
import { continueRun, testKey } from '@/lib/runner'
import { getRun, stopRun } from '@/lib/store'

export const dynamic = 'force-dynamic'

const Body = z.object({ action: z.enum(['stop', 'continue']) })

/** Stop a test run between steps, or continue a stopped one from its last finished step. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Send action: stop or continue.' }, { status: 400 })
  const id = (await ctx.params).id
  const uid = await currentUserId()
  if (parsed.data.action === 'stop') {
    const run = getRun(id)
    if (!run || run.accountId !== testKey(uid)) return NextResponse.json({ error: 'not found' }, { status: 404 })
    return stopRun(id) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'This run has finished.' }, { status: 409 })
  }
  const r = await continueRun(uid, { test: true }, id)
  if ('id' in r) return NextResponse.json(r, { status: 202 })
  const { status, ...body } = r
  return NextResponse.json(body, { status })
}
