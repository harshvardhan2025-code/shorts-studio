import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ShortSettingsInputSchema } from '@shorts/core'
import { currentUserId } from '@/lib/accounts'
import { beginRemake } from '@/lib/remake'

export const dynamic = 'force-dynamic'

const Body = z.object({ chips: z.array(z.string().max(40)).max(10).default([]), notes: z.string().max(500).default(''), settings: ShortSettingsInputSchema.optional() })

/** Retry a test short (one made before any channel was linked) from its saved topic. */
export async function POST(req: Request, ctx: { params: Promise<{ shortId: string }> }) {
  const { shortId } = await ctx.params
  const parsed = Body.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: 'Keep the notes under 500 characters and use valid settings.' }, { status: 400 })
  const r = await beginRemake(await currentUserId(), undefined, shortId, parsed.data)
  if ('ok' in r) return NextResponse.json(r, { status: 202 })
  const { status, ...body } = r
  return NextResponse.json(body, { status })
}
