import { NextResponse } from 'next/server'
import { currentUserId } from '@/lib/accounts'
import { beginTestRun } from '@/lib/runner'
import { RunBody, settingsOf } from '@/lib/run-body'

export const dynamic = 'force-dynamic'

/** Start a test run: shorts from today's trends, no channel needed. Every setting is optional. */
export async function POST(req: Request) {
  const parsed = RunBody.safeParse((await req.json().catch(() => null)) ?? {})
  if (!parsed.success) return NextResponse.json({ error: 'Choose 1 to 10 shorts, and valid settings.' }, { status: 400 })
  const r = await beginTestRun(await currentUserId(), settingsOf(parsed.data))
  if ('id' in r) return NextResponse.json(r, { status: 202 })
  const { status, ...body } = r
  return NextResponse.json(body, { status })
}
