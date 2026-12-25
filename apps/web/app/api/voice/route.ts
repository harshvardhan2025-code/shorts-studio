import { NextResponse } from 'next/server'
import { deleteVoiceSample, listVoiceInfo, saveVoiceSample, sharedDb, updateVoice, type VoiceInfo } from '@shorts/db'
import { ffmpegAvailable } from '@shorts/providers'
import { basicConfig, makePollinations, prepareSample, SampleError, VOICE_PROMPTS } from '@shorts/video'
import { currentUserId } from '@/lib/accounts'
import { checkUpload, MAX_VOICE_BYTES, VoicePatch } from '@/lib/voice-api'

export const dynamic = 'force-dynamic'

/** The user's voices (never their audio): one per language, sharing the switch and the note. */
const view = (all: VoiceInfo[]) => ({
  enabled: all.length ? all.every((v) => v.enabled) : true, useWhere: all[0]?.useWhere ?? '',
  voices: all.map((v) => ({ lang: v.lang, source: v.source, seconds: v.seconds, createdAt: v.createdAt.toISOString() })),
})

/** The user's saved voices, and the sentences to read when recording. */
export async function GET() {
  const uid = await currentUserId()
  return NextResponse.json({ prompts: VOICE_PROMPTS, ...view(await listVoiceInfo(sharedDb(), uid)), maxBytes: MAX_VOICE_BYTES })
}

/** Saves a voice: the raw audio is the body; language, source and consent are headers. */
export async function POST(req: Request) {
  const uid = await currentUserId()
  const check = checkUpload(req.headers)
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status })
  const apiKey = process.env.POLLINATIONS_API_KEY
  if (!apiKey || !(await ffmpegAvailable())) return NextResponse.json({ error: 'Voice cloning is not set up on this server.' }, { status: 503 })
  const audio = new Uint8Array(await req.arrayBuffer())
  if (audio.length === 0 || audio.length > MAX_VOICE_BYTES) return NextResponse.json({ error: 'That file is too large or empty.' }, { status: audio.length ? 413 : 400 })
  try {
    const sample = await prepareSample(makePollinations({ apiKey }), basicConfig(), { audio, lang: check.lang, source: check.source })
    await saveVoiceSample(sharedDb(), uid, { ...sample, lang: check.lang, source: check.source, consentAt: new Date() })
  } catch (e) {
    if (e instanceof SampleError) return NextResponse.json({ error: e.message }, { status: 400 })
    console.error('could not save a voice', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'We could not check that audio just now. Try again in a minute.' }, { status: 502 })
  }
  return NextResponse.json(view(await listVoiceInfo(sharedDb(), uid)))
}

/** Switches the voice on or off, and/or changes the note on where to use it. */
export async function PUT(req: Request) {
  const body = VoicePatch.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid change.' }, { status: 400 })
  const uid = await currentUserId()
  if (!(await updateVoice(sharedDb(), uid, body.data))) return NextResponse.json({ error: 'You have not saved a voice yet.' }, { status: 404 })
  return NextResponse.json(view(await listVoiceInfo(sharedDb(), uid)))
}

/** `?lang=en|hi` deletes that language's voice; without it, all of them. */
export async function DELETE(req: Request) {
  const lang = new URL(req.url).searchParams.get('lang')
  if (lang !== null && lang !== 'en' && lang !== 'hi') return NextResponse.json({ error: 'Unknown language.' }, { status: 400 })
  await deleteVoiceSample(sharedDb(), await currentUserId(), lang ?? undefined)
  return NextResponse.json({ ok: true })
}
