import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { sharedDb, updateProfile } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ ...account.profile, embedding: undefined })
}

/** Save what the user filled in for this account's profile. Unknown fields and invalid values are rejected. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  try {
    const p = await updateProfile(sharedDb(), account.id, await req.json().catch(() => null))
    return NextResponse.json({ ...p, embedding: undefined })
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ error: 'Some fields are invalid.', issues: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }, { status: 400 })
    throw e
  }
}
