import { getVoiceSample, sharedDb } from '@shorts/db'
import { currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** The owner's own saved clip for `?lang=`, for the player on the Settings screen. Nobody else can fetch it. */
export async function GET(req: Request) {
  const lang = new URL(req.url).searchParams.get('lang')
  if (lang !== 'en' && lang !== 'hi') return new Response('Unknown language', { status: 400 })
  const v = await getVoiceSample(sharedDb(), await currentUserId(), lang)
  if (!v) return new Response('Not found', { status: 404 })
  return new Response(v.audio as BodyInit, { headers: { 'content-type': v.mime, 'cache-control': 'private, no-store', 'content-length': String(v.audio.length) } })
}
