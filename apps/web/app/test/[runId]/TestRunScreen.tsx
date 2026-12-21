'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Crumb } from '../../_components/Crumb'
import { RunSetup, type RunSetupProps } from '../../_components/RunSetup'
import { Banner, Dialog } from '../../_components/ui'
import type { TestRunView } from '@/lib/test-runs'

const STEPS = ['Discover', 'Generate', 'Checks']

/** Screen 03b: the test run's progress, then its shorts with Watch and Download, and the way to link a channel to post. */
export function TestRunScreen({ view, setup, canConnect }: { view: TestRunView; setup: RunSetupProps; canConnect: boolean }) {
  const router = useRouter()
  const [watching, setWatching] = useState<string | null>(null)
  const running = view.status === 'running'
  // The run works in the background on the server: ask for fresh progress every few seconds until it ends.
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => router.refresh(), 3000)
    return () => clearInterval(t)
  }, [running, router])

  const files = view.shorts.filter((s) => s.file)
  // Browsers allow one download per click, so the files are requested one after another.
  async function downloadAll() {
    for (const s of files) {
      const a = document.createElement('a')
      a.href = `/api/videos/${s.file}`; a.download = `${s.title}.mp4`
      document.body.append(a); a.click(); a.remove()
      await new Promise((r) => setTimeout(r, 600))
    }
  }

  const step = STEPS.indexOf(view.stage)
  return (
    <main className="wrap">
      <Crumb>Test run</Crumb>
      <div className="ph"><div>
        <h1>{running ? 'Making your test shorts' : view.status === 'failed' ? 'The test run stopped' : 'Test run: shorts ready'}</h1>
        <p>{running ? `${view.shorts.length} of ${view.planned} shorts made. You can leave this page; they appear here when they are done.` : 'Made from what is trending today. Watch and download them here.'}</p>
      </div>
        <div className="btns">{!running && <RunSetup {...setup} label="Run another test" quiet />}</div>
      </div>

      {running && (
        <div className="card">
          <ol className="steps" style={{ listStyle: 'none', display: 'flex', gap: 12, padding: 0, margin: 0, flexWrap: 'wrap' }}>
            {STEPS.map((s, i) => <li key={s} className={'pill ' + (i === step ? 'dot' : 'plain')} aria-current={i === step ? 'step' : undefined}>{i + 1}. {s}</li>)}
          </ol>
        </div>)}

      {(view.error || view.stopped) && <Banner tone="bad">{view.stopped ?? view.error}</Banner>}

      {view.shorts.length > 0 && (
        <div className="stack" style={{ margin: '16px 0' }}>
          {view.shorts.map((s) => (
            <div key={s.id} className="card">
              <div className="line" style={{ flexWrap: 'nowrap', gap: 16 }}>
                <div className="grow">
                  <b style={{ fontSize: 18 }}>{s.title}</b>
                  <div className="small mute">Trend: {s.topic}{s.durationS ? ` · ${Math.round(s.durationS)} sec` : ''}</div>
                </div>
                <span className={'pill dot ' + (s.ready ? '' : 'warn')}>{s.ready ? 'Checks passed' : 'Needs attention'}</span>
                {s.file && <button type="button" className="btn secondary sm" onClick={() => setWatching(s.file!)}>Watch</button>}
                {s.file && <a className="btn secondary sm" href={`/api/videos/${s.file}`} download={`${s.title}.mp4`}>Download</a>}
              </div>
            </div>))}
          {!running && files.length > 1 && <div className="btns"><button type="button" className="btn secondary" onClick={() => void downloadAll()}>Download all</button></div>}
        </div>)}

      {!running && (
        <div className="card">
          <h2 className="sec-t">Post these shorts</h2>
          <p className="small mute">Test shorts can’t be scheduled or posted yet. Link a channel and they move to its Ready tray.</p>
          <div className="btns">
            {canConnect ? <a className="btn" href="/api/oauth/youtube/start">Connect YouTube</a> : <button type="button" className="btn" disabled>Connect YouTube</button>}
            <button type="button" className="btn secondary" disabled title="Coming soon">Connect Instagram</button>
          </div>
        </div>)}

      <Dialog open={!!watching} onClose={() => setWatching(null)} title="Watch">
        {watching && <video src={`/api/videos/${watching}`} controls autoPlay playsInline style={{ width: '100%', maxHeight: '70vh', borderRadius: 12 }} />}
      </Dialog>
    </main>
  )
}
