'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog, Spin } from '../_components/ui'

export interface SavedVoice { enabled: boolean; useWhere: string; seconds: number; lang: 'en' | 'hi'; source: 'recorded' | 'uploaded'; createdAt: string }
type Lang = 'en' | 'hi'

const EXAMPLES = ['Only the intro and the summary', 'The explanation, not the examples', 'Everything that is not a character talking']
const LANG_NAME: Record<Lang, string> = { en: 'English', hi: 'हिन्दी' }

/** Sends the audio as the request body, with what the server needs to check it as headers. */
async function send(method: string, body?: unknown, audio?: { blob: Blob; lang: Lang; source: 'recorded' | 'uploaded' }, query = '') {
  try {
    const res = await fetch(`/api/voice${query}`, audio
      ? { method, cache: 'no-store', headers: { 'content-type': audio.blob.type || 'application/octet-stream', 'x-voice-lang': audio.lang, 'x-voice-source': audio.source, 'x-voice-consent': 'yes' }, body: audio.blob }
      : { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Record<string, any> }
  } catch { return { ok: false, data: { error: 'Could not reach the server.' } } }
}

export interface SavedVoices { enabled: boolean; useWhere: string; voices: { lang: Lang; source: 'recorded' | 'uploaded'; seconds: number; createdAt: string }[] }

export function VoiceCard({ initial, prompts, canClone }: { initial: SavedVoices; prompts: Record<Lang, string>; canClone: boolean }) {
  const router = useRouter()
  const [state, setState] = useState(initial)
  const [adding, setAdding] = useState<Lang | null>(null)
  const [where, setWhere] = useState(initial.useWhere)
  const [busy, setBusy] = useState<'' | 'note' | 'switch' | 'delete'>('')
  const [error, setError] = useState('')
  const [ask, setAsk] = useState<Lang | null>(null)
  const [versions, setVersions] = useState<Record<Lang, number>>({ en: 0, hi: 0 })
  const has = (l: Lang) => state.voices.find((v) => v.lang === l)

  async function change(patch: { enabled?: boolean; useWhere?: string }, what: 'note' | 'switch') {
    setBusy(what); setError('')
    const r = await send('PUT', patch)
    setBusy('')
    if (r.ok) { setState(r.data as SavedVoices); router.refresh() } else setError(String(r.data.error ?? 'That did not work.'))
  }
  async function remove(lang: Lang) {
    setBusy('delete'); setError('')
    const r = await send('DELETE', undefined, undefined, `?lang=${lang}`)
    setBusy(''); setAsk(null)
    if (r.ok) { setState((s) => ({ ...s, voices: s.voices.filter((v) => v.lang !== lang) })); router.refresh() } else setError(String(r.data.error ?? 'That did not work.'))
  }

  if (!canClone) return <><h2 className="sec-t">My voice</h2><p className="mute" style={{ margin: 0 }}>Voice cloning is not set up on this server (it needs a Pollinations key and ffmpeg).</p></>

  return (
    <>
      <h2 className="sec-t">My voice</h2>
      <p className="mute" style={{ margin: '0 0 14px' }}>Narrate your shorts in your own voice, so a tutorial sounds like you. Characters keep their own voices. A voice works only in the language you recorded it in, so add one for each language you make shorts in.</p>
      {state.voices.length > 0 && (
        <>
          <label className="line sub">
            <span className="grow">Use my voice where it fits<span className="small mute" style={{ display: 'block' }}>Every narrated scene, unless you say where below. Off: the normal voices.</span></span>
            <input type="checkbox" checked={state.enabled} disabled={busy === 'switch'} onChange={(e) => void change({ enabled: e.target.checked }, 'switch')} aria-label="Use my voice" /><span className="small">{state.enabled ? 'On' : 'Off'}</span>
          </label>
          <div className="sub">
            <label htmlFor="use-where"><b>Where to use it</b> <span className="small mute">(optional)</span></label>
            <p className="small mute" style={{ margin: '4px 0 8px' }}>Leave empty to use it for all narration. Or say it in your own words and the script is written to match.</p>
            <textarea id="use-where" rows={2} maxLength={300} value={where} placeholder="For example: only the intro and the summary" onChange={(e) => setWhere(e.target.value)} />
            <div className="btns" style={{ marginTop: 8 }}>
              {EXAMPLES.map((x) => <button key={x} type="button" className="chip" onClick={() => setWhere(x)}>{x}</button>)}
            </div>
            <div className="btns" style={{ marginTop: 10 }}>
              <button type="button" className="btn sm" disabled={busy === 'note' || where.trim() === state.useWhere} onClick={() => void change({ useWhere: where }, 'note')}><Spin on={busy === 'note'} />Save</button>
            </div>
          </div>
        </>)}
      {(['en', 'hi'] as const).map((lang) => {
        const v = has(lang)
        return (
          <div key={lang} className="sub">
            <div className="line" style={{ marginBottom: v || adding === lang ? 10 : 0 }}>
              <b className="grow">{LANG_NAME[lang]} voice</b>
              {v && adding !== lang && <span className="pill ok">Saved</span>}
              {!v && adding !== lang && <button type="button" className="btn secondary sm" onClick={() => { setAdding(lang); setError('') }}>Add my {LANG_NAME[lang]} voice</button>}
            </div>
            {v && adding !== lang && (
              <>
                <audio controls preload="none" src={`/api/voice/sample?lang=${lang}&v=${versions[lang]}`} style={{ width: '100%' }} />
                <div className="small mute" style={{ margin: '8px 0 10px' }}>{v.seconds.toFixed(0)} seconds · {v.source === 'recorded' ? 'recorded here' : 'uploaded'} · saved {new Date(v.createdAt).toLocaleDateString()}</div>
                <div className="btns">
                  <button type="button" className="btn secondary sm" onClick={() => { setAdding(lang); setError('') }}>Replace</button>
                  <button type="button" className="btn danger sm" onClick={() => setAsk(lang)}>Delete</button>
                </div>
              </>)}
            {adding === lang && (
              <Capture lang={lang} prompts={prompts} replacing={!!v} onCancel={() => setAdding(null)}
                onSaved={(next) => { setState(next); setWhere(next.useWhere); setAdding(null); setVersions((x) => ({ ...x, [lang]: x[lang] + 1 })); router.refresh() }} />)}
          </div>)
      })}
      {error && <div className="banner bad" style={{ marginTop: 12 }}>{error}</div>}
      <Dialog open={ask !== null} onClose={() => setAsk(null)} title="Delete this voice?">
        <p>Your saved {ask ? LANG_NAME[ask] : ''} voice is removed from this app. Shorts already made keep the voice they have.</p>
        <div className="btns"><button type="button" className="btn secondary" onClick={() => setAsk(null)}>Keep it</button>
          <button type="button" className="btn danger" disabled={busy === 'delete'} onClick={() => ask && void remove(ask)}><Spin on={busy === 'delete'} />Delete this voice</button></div>
      </Dialog>
    </>
  )
}

function Capture({ lang, prompts, replacing, onCancel, onSaved }: { lang: Lang; prompts: Record<Lang, string>; replacing: boolean; onCancel: () => void; onSaved: (v: SavedVoices) => void }) {
  const [mode, setMode] = useState<'record' | 'upload'>('record')
  const [consent, setConsent] = useState(false)
  const [clip, setClip] = useState<{ blob: Blob; url: string; source: 'recorded' | 'uploaded' } | null>(null)
  const [recording, setRecording] = useState(false)
  const [mic, setMic] = useState<'unknown' | 'ok' | 'none' | 'denied'>('unknown')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rec = useRef<MediaRecorder | null>(null)

  useEffect(() => { setMic(typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia ? 'none' : 'ok') }, [])
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url) }, [clip])

  const keep = (blob: Blob, source: 'recorded' | 'uploaded') => { setClip({ blob, url: URL.createObjectURL(blob), source }); setError('') }
  async function start() {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      const parts: Blob[] = []
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); keep(new Blob(parts, { type: r.mimeType || type || 'audio/webm' }), 'recorded') }
      rec.current = r; r.start(); setRecording(true)
    } catch (e) { setMic((e as DOMException)?.name === 'NotAllowedError' ? 'denied' : 'none') }
  }
  const stop = () => { rec.current?.stop(); setRecording(false) }
  async function save() {
    if (!clip) return
    setBusy(true); setError('')
    const r = await send('POST', undefined, { blob: clip.blob, lang, source: clip.source })
    setBusy(false)
    if (r.ok) onSaved(r.data as SavedVoices); else setError(String(r.data.error ?? 'That did not work.'))
  }

  return (
    <>
      <div className="seg" role="group" aria-label="How to give your voice" style={{ marginBottom: 12 }}>
        <button type="button" className="btn secondary sm" aria-pressed={mode === 'record'} onClick={() => { setMode('record'); setClip(null) }}>Record</button>
        <button type="button" className="btn secondary sm" aria-pressed={mode === 'upload'} onClick={() => { setMode('upload'); setClip(null) }} style={{ marginLeft: 6 }}>Upload a file</button>
      </div>
      {mode === 'record' ? (
        <div className="sub">
          {mic === 'none' || mic === 'denied' ? (
            <p style={{ margin: 0 }}>{mic === 'denied' ? 'The browser was not allowed to use your microphone. Allow it for this site in the address bar, then try again, or upload a file instead.' : 'This browser or device cannot record sound. Upload a file instead.'}</p>
          ) : (
            <>
              <p className="small mute" style={{ margin: '0 0 8px' }}>Press Record and read this out loud, clearly, in a quiet room (about 10 seconds):</p>
              <p style={{ fontSize: 17, lineHeight: 1.5, margin: '0 0 12px' }}>{prompts[lang]}</p>
              <div className="btns">
                {recording
                  ? <button type="button" className="btn danger" onClick={stop}>Stop</button>
                  : <button type="button" className="btn secondary" onClick={() => void start()}>{clip ? 'Record again' : 'Record'}</button>}
                {recording && <span className="pill warn">Recording…</span>}
              </div>
            </>)}
        </div>
      ) : (
        <div className="sub">
          <p className="small mute" style={{ margin: '0 0 8px' }}>One person speaking, 5 seconds or more (the first 30 seconds are used), little noise and no music. mp3, wav, m4a, ogg or webm, up to 8 MB.</p>
          <input type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac" aria-label="Voice file" onChange={(e) => { const f = e.target.files?.[0]; if (f) keep(f, 'uploaded') }} />
        </div>
      )}
      {clip && <div className="sub"><div className="small mute" style={{ marginBottom: 6 }}>Listen before you save it:</div><audio controls src={clip.url} style={{ width: '100%' }} /></div>}
      <label className="line sub">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: 'auto' }} aria-label="This is my own voice" />
        <span className="grow small">This is my own voice, or I have the right to use it, and I agree that an AI voice model copies it to narrate my shorts. I will not use someone else’s voice without their permission.</span>
      </label>
      {error && <div className="banner bad">{error}</div>}
      <div className="btns">
        <button type="button" className="btn secondary" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn" disabled={!clip || !consent || busy || recording} onClick={() => void save()}><Spin on={busy} />{replacing ? `Replace my ${LANG_NAME[lang]} voice` : `Save my ${LANG_NAME[lang]} voice`}</button>
      </div>
      {busy && <p className="small mute" style={{ marginBottom: 0 }}>Checking your voice. This takes a few seconds.</p>}
    </>
  )
}
