import { createReadStream, existsSync, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { Readable } from 'node:stream'
import { ownsVideo, sharedDb } from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** Serve a stored video to its owner, with Range support so the browser can seek. */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const key = basename((await params).key)
  const file = join(videoDir(), key)
  if (!/^[\w.-]+\.mp4$/.test(key) || !existsSync(file)) return new Response('Not found', { status: 404 })
  if (!(await ownsVideo(sharedDb(), await currentUserId(), key))) return new Response('Not found', { status: 404 })
  const size = statSync(file).size
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') ?? '')
  const start = m?.[1] ? Number(m[1]) : 0
  const end = m?.[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  const status = m ? 206 : 200
  const body = Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream
  return new Response(body, {
    status,
    headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': String(end - start + 1),
      ...(m ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) },
  })
}
