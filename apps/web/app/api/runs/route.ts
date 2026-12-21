import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ownedAccount } from '@/lib/accounts'
import { beginRun } from '@/lib/runner'

export const dynamic = 'force-dynamic'

const Body = z.object({ accountId: z.string(), n: z.number().int().min(1).max(10).optional(), pro: z.number().int().min(0).max(10).optional() })

/** Start a run for one connected channel. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose 1 to 10 shorts.' }, { status: 400 })
  const { uid, account } = await ownedAccount(parsed.data.accountId)
  if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })
  if (account.status !== 'connected') return NextResponse.json({ error: 'Reconnect this channel first.' }, { status: 409 })
  const r = await beginRun(uid, account, parsed.data.n, parsed.data.pro)
  if ('id' in r) return NextResponse.json(r, { status: 202 })
  const { status, ...body } = r
  return NextResponse.json(body, { status })
}
