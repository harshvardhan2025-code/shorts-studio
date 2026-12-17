import { NextResponse } from 'next/server'
import { listNotifications, markAllRead, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json({ items: await listNotifications(sharedDb(), await currentUserId()) })
}

/** Mark all read. */
export async function POST() {
  await markAllRead(sharedDb(), await currentUserId())
  return NextResponse.json({ ok: true })
}
