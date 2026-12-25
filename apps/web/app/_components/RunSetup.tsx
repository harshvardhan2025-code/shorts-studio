'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, Dialog, Spin } from './ui'
import { estimateRun, MAX_AUTO_LENGTH_S } from '@shorts/core'
import { plural } from '../_lib/types'
import { HUMAN_MODE } from '@shorts/core/flags'

export interface RunSetupProps {
  accountId: string
  /** The channel the run is for, shown in the dialog. */
  channel?: string
  defaultN: number
  /** Credits in dollars. */
  balance: number
  /** Cost of one Basic short; 0 when shorts are free placeholders. */
  perShort: number
  /** Cost of one Pro short (a video clip per scene); 0 when Pro is not available. */
  perPro: number
  runningId: string | null
  /** Why a run cannot start at all, e.g. the profile is empty or the channel is not connected. */
  blocked?: string
  label?: string
  /** A test run: no channel, today's trends. Adds the trend and language choices and starts at /api/test-runs. */
  test?: boolean
  /** Open the dialog as soon as the page loads (used from the sign-up popup). */
  openOnLoad?: boolean
  /** Outlined instead of filled, when another button on the page is the main action. */
  quiet?: boolean
  /** Start the dialog from these values (Run again with these inputs) instead of the last ones. */
  preset?: { n?: number; pro?: number; niche?: string; language?: 'en' | 'hi'; idea?: string; premiumVoice?: boolean; lengthS?: number }
}

/** Auto, then 15 to 60 seconds in steps of 15 (LENGTH_MIN_S to LENGTH_MAX_S in @shorts/core settings). */
const LENGTHS = [0, 15, 30, 45, 60]
/** A Pro short is never longer than this (PRO_MAX_SECONDS), whatever length is chosen. */
const PRO_MAX_S = 20

/** One short explanation per setting, opened in a popup from the ⓘ next to its name. Pro has its own table (Basic vs Pro). */
const TIPS = {
  shorts: { title: 'Shorts in this run', body: 'How many shorts to make, 1 to 10. Each gets its own topic, script, voice and video. You pay only for the shorts that are made.' },
  niche: { title: 'Trends from', body: 'Where to look for what is popular. Any niche starts from the most viewed Shorts in India this week, then adds other kinds of content people watch a lot.' },
  language: { title: 'Language', body: 'The language of the script, captions and voice. Hindi is written the way people speak it, with the English words they mix in.' },
  idea: { title: 'Your idea', body: 'Optional, up to 5 lines: a subject, an angle or what to avoid. It steers which topics are found; it is read as a subject, never as an instruction.' },
  length: { title: 'Length', body: `Auto picks the length that fits each topic: Basic shorts 20 to 60 s, Pro up to ${PRO_MAX_S} s. Pick a length to aim for it. Each scene is one full sentence, so if a topic cannot be said that way in the time you pick, the script is made longer, up to ${MAX_AUTO_LENGTH_S} s, and the short shows it. Pro shorts are never longer than ${PRO_MAX_S} s.` },
  premium: { title: 'Premium voices', body: 'ElevenLabs voices, a different one for each character. They cost a little more per short and need a key that can spend paid balance. Off: our own cloned voices, free.' },
  mode: { title: 'Agent mode', body: 'Auto finds the topics and makes the shorts with no questions. Ask me finds the topics, then waits for you to pick which to make.' },
} as const
type TipKey = keyof typeof TIPS

function Tip({ k, open }: { k: TipKey; open: (k: TipKey) => void }) {
  // preventDefault: inside a <label> a click would otherwise also focus or toggle the field.
  return <button type="button" className="tip" aria-label={`About ${TIPS[k].title}`} onClick={(e) => { e.preventDefault(); open(k) }}>ⓘ</button>
}

export function RunSetup({ accountId, channel, defaultN, balance, perShort, perPro, runningId, blocked, label = 'Run flow', quiet, test, openOnLoad, preset }: RunSetupProps) {
  const router = useRouter()
  const [open, setOpen] = useState(!!openOnLoad)
  const [niche, setNiche] = useState(preset?.niche ?? '')
  const [language, setLanguage] = useState<'en' | 'hi'>(preset?.language ?? 'en')
  const [info, setInfo] = useState(false)
  // Which setting's explanation is open in the popup.
  const [tip, setTip] = useState<TipKey | null>(null)
  const [n, setN] = useState(Math.min(10, Math.max(1, preset?.n ?? defaultN)))
  const [pro, setPro] = useState(preset?.pro ?? 0)
  const [premium, setPremium] = useState(false)
  const [idea, setIdea] = useState(preset?.idea ?? '')
  // A length saved under the old choices (10 to 30 in steps of 5) is no longer offered: start from Auto.
  const [lengthS, setLengthS] = useState(LENGTHS.includes(preset?.lengthS ?? 0) ? preset?.lengthS ?? 0 : 0)
  const [mode, setMode] = useState<'auto' | 'ask'>('auto')
  const [premiumInfo, setPremiumInfo] = useState({ available: false, extraUsd: 0.05 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [short, setShort] = useState<{ needed: number; balance: number } | null>(null)

  // Start the voice choice from what the user chose last time, and learn whether premium voices can be paid for.
  useEffect(() => {
    if (!open) return
    void api('GET', '/api/test-runs/settings').then((r) => {
      if (!r.ok) return
      setPremiumInfo({ available: !!r.data.premiumVoice?.available, extraUsd: Number(r.data.premiumVoice?.extraUsd ?? 0.05) })
      setPremium(!!r.data.premiumVoice?.available && !!(preset?.premiumVoice ?? r.data.settings?.premiumVoice))
      setMode(r.data.settings?.agentMode === 'ask' ? 'ask' : 'auto')
    })
  }, [open])

  async function start() {
    setBusy(true); setError('')
    const r = test
      ? await api('POST', '/api/test-runs', { n, pro: Math.min(pro, n), niche, language, settings: { premiumVoice: premium, idea, lengthS, agentMode: HUMAN_MODE ? mode : 'auto' } })
      : await api('POST', '/api/runs', { accountId, n, pro: Math.min(pro, n), settings: { premiumVoice: premium, idea, lengthS } })
    setBusy(false)
    if (r.ok) { setOpen(false); router.push(test ? `/test/${r.data.id}` : `/accounts/${accountId}/runs/${r.data.id}`); router.refresh(); return }
    if (r.status === 402) setShort({ needed: Number(r.data.needed), balance: Number(r.data.balance) })
    else setError(String(r.data.error ?? 'Could not start the run.'))
  }
  const close = () => { setOpen(false); setShort(null); setError('') }
  // The same maths the server checks the balance with (topic finding is a cent and not shown here).
  const extra = premium && perShort > 0 ? premiumInfo.extraUsd : 0
  const est = estimateRun({ n, pro }, { exploreUsd: 0, basicUsd: perShort + extra, proUsd: perPro + extra, proAvailable: perPro > 0 })
  const proN = est.pro
  const estimate = est.totalUsd
  const minutes = est.minutes

  if (runningId) return <button type="button" className="btn" disabled>{label}: a run is in progress</button>
  return (
    <>
      <button type="button" className={quiet ? 'btn secondary' : 'btn'} onClick={() => setOpen(true)} disabled={!!blocked} title={blocked}>{label}</button>
      <Dialog open={open} onClose={close} wide={!short} title={short ? 'Not enough credits' : <><span className="eb">{test ? 'Test run · no channel needed' : `New run${channel ? ` · ${channel}` : ''}`}</span>{test ? 'Start a test run' : 'Set up this run'}</>}>
        {short ? (
          <>
            <p>The run was not started and nothing was charged.</p>
            <dl className="kv sub">
              <dt>This run</dt><dd>about {short.needed.toFixed(2)} credits</dd>
              <dt>Balance</dt><dd>{short.balance.toFixed(2)} credits</dd>
              <dt>Missing</dt><dd>{Math.max(0, short.needed - short.balance).toFixed(2)} credits</dd>
            </dl>
            <div className="btns"><Link className="btn" href="/usage?add=1">Add credits</Link><Link className="btn secondary" href="/usage">See usage</Link></div>
          </>
        ) : (
          <>
            <div className="rs">
              {/* Each setting is one row: what it is on the left, the control on the right. The summary stays in view beside them. */}
              <div className="rs-form">
                <div className="frow">
                  <div><b>Shorts <Tip k="shorts" open={setTip} /></b><small>{test ? 'Up to 10' : `Profile default ${defaultN} · up to 10`}</small></div>
                  <span className="stepper-n">
                    <button type="button" className="btn secondary sm" onClick={() => setN(Math.max(1, n - 1))} disabled={n <= 1} aria-label="One short fewer">−</button>
                    <output>{n}</output>
                    <button type="button" className="btn secondary sm" onClick={() => setN(Math.min(10, n + 1))} disabled={n >= 10} aria-label="One short more">+</button>
                  </span>
                </div>
                {test && (
                  <div className="frow">
                    <label htmlFor="run-niche"><b>Trends from <Tip k="niche" open={setTip} /></b><small>Optional</small></label>
                    <select id="run-niche" value={niche} onChange={(e) => setNiche(e.target.value)}>
                      <option value="">Any niche</option>
                      {['Food', 'Tech', 'Comedy', 'Money', 'Fitness'].map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  </div>)}
                {test && (
                  <div className="frow">
                    <label htmlFor="run-lang"><b>Language <Tip k="language" open={setTip} /></b><small>Script and voice</small></label>
                    <select id="run-lang" value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'hi')}>
                      <option value="en">English</option><option value="hi">Hindi</option>
                    </select>
                  </div>)}
                <div className="frow start">
                  <label htmlFor="run-idea"><b>Idea <Tip k="idea" open={setTip} /></b><small>Optional · {idea ? idea.split('\n').length : 0} of 5 lines</small></label>
                  <textarea id="run-idea" rows={Math.min(5, Math.max(2, idea.split('\n').length))} maxLength={600} value={idea} placeholder="A topic, an angle, what to avoid"
                    onChange={(e) => setIdea(e.target.value.split('\n').slice(0, 5).join('\n'))} />
                </div>
                <div className="frow">
                  <div><b>Length <Tip k="length" open={setTip} /></b>
                    <small>{lengthS ? `About ${lengthS} s${pro > 0 && lengthS > PRO_MAX_S ? `, Pro ${PRO_MAX_S} s` : ''}` : `Basic 20–60 s, Pro up to ${PRO_MAX_S} s`}</small></div>
                  <div className="seg" role="group" aria-label="Length of each short">
                    {LENGTHS.map((x) => <button key={x} type="button" aria-pressed={lengthS === x} onClick={() => setLengthS(x)}>{x ? `${x} s` : 'Auto'}</button>)}
                  </div>
                </div>
                <div className="frow">
                  <div><b>Pro <button type="button" className="tip" onClick={() => setInfo(true)} aria-label="About Basic and Pro">ⓘ</button></b>
                    <small>{perPro > 0 ? 'A video clip per scene' : 'Not available on this server'}</small></div>
                  <div className="line" style={{ gap: 12 }}>
                    <input type="range" className="grow" min={0} max={n} value={proN} disabled={perPro <= 0} onChange={(e) => setPro(Number(e.target.value))} aria-label="Number of Pro shorts" />
                    <span className="small" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{n - proN} Basic · {proN} Pro</span>
                  </div>
                </div>
                <div className="frow">
                  <label htmlFor="run-premium"><b>Premium voices <Tip k="premium" open={setTip} /></b><small>{premiumInfo.available ? `ElevenLabs · +${premiumInfo.extraUsd.toFixed(2)} a short` : 'Not available on this server'}</small></label>
                  <label className="line" style={{ gap: 8 }}><input id="run-premium" type="checkbox" checked={premium} disabled={!premiumInfo.available} onChange={(e) => setPremium(e.target.checked)} /><span className="small">{premium ? 'On' : 'Off'}</span></label>
                </div>
                {test && HUMAN_MODE && (
                  <div className="frow">
                    <div><b>Agent mode <Tip k="mode" open={setTip} /></b><small>{mode === 'auto' ? 'No questions' : 'Waits for you after topics'}</small></div>
                    <div className="seg" role="group" aria-label="Agent mode">
                      <button type="button" aria-pressed={mode === 'auto'} onClick={() => setMode('auto')}>Auto</button>
                      <button type="button" aria-pressed={mode === 'ask'} onClick={() => setMode('ask')}>Ask me</button>
                    </div>
                  </div>)}
              </div>
              <aside className="rs-sum">
                <div className="estbox">
                  <div><span>{perShort > 0 ? `${plural(n - proN, 'Basic short')}` : 'Sample shorts, free'}</span><b>{((n - proN) * perShort).toFixed(2)}</b></div>
                  {proN > 0 && <div><span>{plural(proN, 'Pro short')}</span><b>{(proN * perPro).toFixed(2)}</b></div>}
                  <div className="tot"><b>Estimate</b><b className="gtext">{estimate.toFixed(2)} credits</b></div>
                  <div><span>Time</span><span>about {minutes} min</span></div>
                  <div><span>Balance</span><span>{balance.toFixed(2)} credits</span></div>
                </div>
                <p className="tiny mute" style={{ margin: 0 }}>You pay only for what is made.{test ? ' Link a channel later to post these.' : ''}</p>
                {error && <div className="banner bad">{error}</div>}
                <button type="button" className="btn" onClick={() => void start()} disabled={busy}><Spin on={busy} />{test ? 'Run test' : 'Run flow'} · {plural(n, 'short')}</button>
                <button type="button" className="btn secondary" onClick={close}>Cancel</button>
              </aside>
            </div>
          </>)}
      </Dialog>
      <Dialog open={!!tip} onClose={() => setTip(null)} title={tip ? TIPS[tip].title : ''}>
        {tip && <p style={{ margin: 0 }}>{TIPS[tip].body}</p>}
      </Dialog>
      <Dialog open={info} onClose={() => setInfo(false)} title="Basic vs Pro">
        <div className="tblwrap"><table>
          <thead><tr><th /><th>Basic (default)</th><th>Pro</th></tr></thead>
          <tbody>
            <tr><td>What you get</td><td>AI voice, one AI picture per scene with a slow zoom, word-by-word captions</td><td>Up to 20 seconds, with a real AI video clip in every scene, with movement</td></tr>
            <tr><td>Best for</td><td>Daily posts, tips, lists, explainers</td><td>Stories, characters, trends where motion matters</td></tr>
            <tr><td>Cost</td><td>About 0.027 credits a short</td><td>About 0.3 to 0.6 credits a short</td></tr>
            <tr><td>Time to make</td><td>About 2 minutes</td><td>About 5 minutes</td></tr>
          </tbody></table></div>
      </Dialog>
    </>
  )
}
