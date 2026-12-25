import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ownedAccount } from '@/lib/accounts'
import { continueRun } from '@/lib/runner'
import { getRun, stopRun } from '@/lib/store'

export const dynamic = 'force-dynamic'

const Body = z.object({ accountId: z.string(), action: z.enum(['stop', 'continue']) })

/** Stop a channel's run between steps, or continue a stopped one from its last finished step. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Send accountId and action: stop or continue.' }, { status: 400 })
  const { uid, account } = await ownedAccount(parsed.data.accountId)
  if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })
  const id = (await ctx.params).id
  if (parsed.data.action === 'stop') {
    const run = getRun(id)
    if (!run || run.accountId !== account.id) return NextResponse.json({ error: 'not found' }, { status: 404 })
    return stopRun(id) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'This run has finished.' }, { status: 409 })
  }
  if (account.status !== 'connected') return NextResponse.json({ error: 'Reconnect this channel first.' }, { status: 409 })
  const r = await continueRun(uid, { account }, id)
  if ('id' in r) return NextResponse.json(r, { status: 202 })
  const { status, ...body } = r
  return NextResponse.json(body, { status })
}
