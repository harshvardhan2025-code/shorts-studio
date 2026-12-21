import { NextResponse } from 'next/server'
import { z } from 'zod'
import { currentUserId } from '@/lib/accounts'
import { beginTestRun } from '@/lib/runner'

export const dynamic = 'force-dynamic'

const Body = z.object({
  n: z.number().int().min(1).max(10).optional(), pro: z.number().int().min(0).max(10).optional(),
  niche: z.enum(['', 'Food', 'Tech', 'Comedy', 'Money', 'Fitness']).optional(), language: z.enum(['en', 'hi']).optional(),
})

/** Start a test run: shorts from today's trends, no channel needed. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose 1 to 10 shorts.' }, { status: 400 })
  const { n, pro, niche, language } = parsed.data
  const r = await beginTestRun(await currentUserId(), { niche, language }, n, pro)
  if ('id' in r) return NextResponse.json(r, { status: 202 })
  const { status, ...body } = r
  return NextResponse.json(body, { status })
}
