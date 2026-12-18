import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/** For the host's health check: answers as soon as the server is up, without touching the database. */
export const GET = () => NextResponse.json({ ok: true })
