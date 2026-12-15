import { NextResponse } from 'next/server'
import { disconnectYoutube } from '@shorts/accounts'
import { disconnectAccount, sharedDb } from '@shorts/db'
import { deleteAccount, deps, ownedAccount, youtubeConfig } from '@/lib/accounts'

/** Default: disconnect (tokens wiped, profile kept). `?delete=1`: remove the account and its profile entirely. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const cfg = youtubeConfig()
  // YouTube also revokes the grant at Google; other platforms just wipe our copy of the tokens.
  if (cfg && account.platform === 'youtube') await disconnectYoutube(deps(cfg), account.id)
  else await disconnectAccount(sharedDb(), account.id)
  if (new URL(req.url).searchParams.get('delete')) await deleteAccount(sharedDb(), account.id)
  return NextResponse.json({ ok: true })
}
