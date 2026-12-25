import { NextResponse } from 'next/server'
import { ShortSettingsInputSchema } from '@shorts/core'
import { getChannelDefaults, setChannelDefaults, sharedDb } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'
import { channelSettings } from '@/lib/settings'

export const dynamic = 'force-dynamic'

/** This channel's saved run settings (`defaults`) and what a run would use if the user changed nothing (`settings`). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { uid, account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ defaults: (await getChannelDefaults(sharedDb(), uid, account.id)) ?? {}, settings: channelSettings(account) })
}

/** Replace this channel's saved run settings. Any subset; invalid values are rejected and nothing is saved. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { uid, account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const parsed = ShortSettingsInputSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Some settings are invalid.', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }, { status: 400 })
  if (!(await setChannelDefaults(sharedDb(), uid, account.id, parsed.data))) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const defaults = (await getChannelDefaults(sharedDb(), uid, account.id)) ?? {}
  return NextResponse.json({ defaults, settings: channelSettings({ ...account, profile: { ...account.profile, defaultSettings: defaults } }) })
}
