'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api, Dialog, Spin } from './ui'
import { plural } from '../_lib/types'

export interface RunSetupProps {
  accountId: string
  /** The channel the run is for, shown in the dialog. */
  channel?: string
  defaultN: number
  /** Credits in dollars. */
  balance: number
  /** Cost of one Basic short; 0 when shorts are free placeholders. */
  perShort: number
  /** A paid account. A free one sees nothing about Pro. */
  paid: boolean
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
}

export function RunSetup({ accountId, channel, defaultN, balance, perShort, paid, perPro, runningId, blocked, label = 'Run flow', quiet, test, openOnLoad }: RunSetupProps) {
  const router = useRouter()
  const [open, setOpen] = useState(!!openOnLoad)
  const [niche, setNiche] = useState('')
  const [language, setLanguage] = useState<'en' | 'hi'>('en')
  const [info, setInfo] = useState(false)
  const [n, setN] = useState(Math.min(10, Math.max(1, defaultN)))
  const [pro, setPro] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [short, setShort] = useState<{ needed: number; balance: number } | null>(null)

  async function start() {
    setBusy(true); setError('')
    const r = test
      ? await api('POST', '/api/test-runs', { n, pro: Math.min(pro, n), niche, language })
      : await api('POST', '/api/runs', { accountId, n, pro: Math.min(pro, n) })
    setBusy(false)
    if (r.ok) { setOpen(false); router.push(test ? `/test/${r.data.id}` : `/accounts/${accountId}/runs/${r.data.id}`); router.refresh(); return }
    if (r.status === 402) setShort({ needed: Number(r.data.needed), balance: Number(r.data.balance) })
    else setError(String(r.data.error ?? 'Could not start the run.'))
  }
  const close = () => { setOpen(false); setShort(null); setError('') }
  const proN = perPro > 0 ? Math.min(pro, n) : 0
  const estimate = (n - proN) * perShort + proN * perPro
  // About 2 minutes per Basic short and 5 per Pro short (clips take 40 to 90 s each).
  const minutes = (n - proN) * 2 + proN * 5

  if (runningId) return <button type="button" className="btn" disabled>{label}: a run is in progress</button>
  return (
    <>
      <button type="button" className={quiet ? 'btn secondary' : 'btn'} onClick={() => setOpen(true)} disabled={!!blocked} title={blocked}>{label}</button>
      <Dialog open={open} onClose={close} title={short ? 'Not enough credits' : <><span className="eb">{test ? 'Test run · no channel needed' : `New run${channel ? ` · ${channel}` : ''}`}</span>{test ? 'Start a test run' : 'Set up this run'}</>}>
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
            <p className="small mute" style={{ margin: '0 0 16px' }}>{test ? 'Shorts made from what is trending today. You can watch and download them; linking a channel moves them to its Ready tray so you can post.' : `Pick how many shorts to make${paid ? ' and how many of them are Pro' : ''}. You see the cost before anything starts.`}</p>
            <div className="line" style={{ marginBottom: 16 }}>
              <div className="grow"><b>Shorts in this run</b><div className="tiny mute">{test ? 'Up to 10.' : `Your profile default is ${defaultN}. Up to 10.`}</div></div>
              <span className="stepper-n">
                <button type="button" className="btn secondary sm" onClick={() => setN(Math.max(1, n - 1))} disabled={n <= 1} aria-label="One short fewer">−</button>
                <output>{n}</output>
                <button type="button" className="btn secondary sm" onClick={() => setN(Math.min(10, n + 1))} disabled={n >= 10} aria-label="One short more">+</button>
              </span>
            </div>
            {test && (
              <div className="line" style={{ marginBottom: 16, gap: 12 }}>
                <label className="grow"><b>Trends from</b><div className="tiny mute">Optional</div>
                  <select value={niche} onChange={(e) => setNiche(e.target.value)} style={{ width: '100%' }}>
                    <option value="">Any niche</option>
                    {['Food', 'Tech', 'Comedy', 'Money', 'Fitness'].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select></label>
                <label className="grow"><b>Language</b><div className="tiny mute">Voice and script</div>
                  <select value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'hi')} style={{ width: '100%' }}>
                    <option value="en">English</option><option value="hi">Hindi</option>
                  </select></label>
              </div>)}
            {paid && <div style={{ marginBottom: 16 }}>
              <div className="line" style={{ gap: 8 }}><b>How many are Pro?</b>
                <button type="button" className="pill" style={{ cursor: 'pointer' }} onClick={() => setInfo(true)}>ⓘ Basic vs Pro</button>{perPro <= 0 && <span className="pill plain">Not available</span>}
                <span className="grow" style={{ textAlign: 'right', fontWeight: 700 }}>{n - proN} Basic · {proN} Pro</span></div>
              <div className="tiny mute">{perPro > 0 ? 'Pro shorts are up to 20 seconds long, with a real AI video clip in every scene. Basic shorts are made first.' : 'Pro needs a Pollinations key that can spend paid balance, so every short is Basic.'}</div>
              <input type="range" min={0} max={n} value={proN} disabled={perPro <= 0} onChange={(e) => setPro(Number(e.target.value))} aria-label="Number of Pro shorts" />
            </div>}
            <div className="estbox">
              <div><span>{perShort > 0 ? `${plural(n - proN, 'Basic short')} × about ${perShort.toFixed(3)}` : 'Sample shorts, free'}</span><b>{((n - proN) * perShort).toFixed(2)}</b></div>
              {paid && <div><span>{plural(proN, 'Pro short')} (up to 20 s) × about {perPro.toFixed(2)}</span><b>{(proN * perPro).toFixed(2)}</b></div>}
              <div className="tot"><b>Estimated cost</b><b className="gtext">about {estimate.toFixed(2)} credits</b></div>
              <div><span>Time to make</span><span>about {minutes} {minutes === 1 ? 'minute' : 'minutes'}</span></div>
              <div><span>Your balance</span><span>{balance.toFixed(2)} credits</span></div>
            </div>
            <p className="small" style={{ margin: '14px 0', padding: '10px 14px', borderRadius: 12, background: 'var(--sel)' }}>You pay only for what is made.{paid ? ' Basic shorts are made first, and a Pro short waits if credits run out.' : ''}</p>
            {error && <div className="banner bad">{error}</div>}
            <div className="btns">
              <button type="button" className="btn secondary" onClick={close}>Cancel</button>
              <button type="button" className="btn" onClick={() => void start()} disabled={busy}><Spin on={busy} />{test ? 'Run test' : 'Run flow'} · {plural(n, 'short')}</button>
            </div>
          </>)}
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
