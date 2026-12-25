import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ShortSettingsInputSchema } from '@shorts/core'
import { ownedAccount } from '@/lib/accounts'
import { beginRemake } from '@/lib/remake'

export const dynamic = 'force-dynamic'

const Body = z.object({ chips: z.array(z.string().max(40)).max(10).default([]), notes: z.string().max(500).default(''), settings: ShortSettingsInputSchema.optional() })

export async function POST(req: Request, ctx: { params: Promise<{ id: string; shortId: string }> }) {
  const { id, shortId } = await ctx.params
  const { uid, account } = await ownedAccount(id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const parsed = Body.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: 'Keep the notes under 500 characters and use valid settings.' }, { status: 400 })
  const r = await beginRemake(uid, account, shortId, parsed.data)
  if ('ok' in r) return NextResponse.json(r, { status: 202 })
  const { status, ...body } = r
  return NextResponse.json(body, { status })
}
