import { NextResponse } from 'next/server'
import { getRunRow, sharedDb } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'
import { INTERRUPTED, getRun } from '@/lib/store'

export const dynamic = 'force-dynamic'

/** One run, in full. Live runs come from memory, finished ones from the database. Only the owner of the account can read it. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const live = getRun(id)
  if (live) {
    const { account } = await ownedAccount(live.accountId)
    if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
    return NextResponse.json(live)
  }
  // Saved runs are looked up inside the account(s) the user owns, via the account id the page passes along.
  const accountId = new URL(_req.url).searchParams.get('accountId')
  const { account } = accountId ? await ownedAccount(accountId) : { account: null }
  const row = account && (await getRunRow(sharedDb(), account.id, id))
  if (!account || !row) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({
    id: row.id, accountId: account.id, sample: row.sample, status: row.status === 'running' ? 'failed' : row.status, stage: row.status === 'done' ? 'Done' : 'Failed',
    error: row.status === 'running' ? INTERRUPTED : row.error ?? undefined,
    startedAt: row.startedAt.toISOString(), finishedAt: row.finishedAt.toISOString(), profile: row.profile, result: row.result,
  })
}
