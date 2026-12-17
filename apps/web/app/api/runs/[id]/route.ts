import { NextResponse } from 'next/server'
import { ownedAccount } from '@/lib/accounts'
import { runView } from '@/lib/runs'

export const dynamic = 'force-dynamic'

/** One run of a channel the user owns (`?accountId=`). Polled while the run works. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const accountId = new URL(req.url).searchParams.get('accountId')
  const account = accountId ? (await ownedAccount(accountId)).account : undefined
  const view = account && (await runView(account.id, (await ctx.params).id))
  return view ? NextResponse.json(view) : NextResponse.json({ error: 'not found' }, { status: 404 })
}
