import Link from 'next/link'
import { currentUser } from '@/lib/accounts'
import { runLines } from '@/lib/runs'
import { testLibrary, testSetup } from '@/lib/test-runs'
import { AutoRefresh } from '../_components/AutoRefresh'
import { Crumb } from '../_components/Crumb'
import { RunSetup } from '../_components/RunSetup'
import { plural, when } from '../_lib/types'

export const dynamic = 'force-dynamic'

const FIRST = 6

/** Every test run of the user, as the channel's Runs page lists its runs. */
export default async function TestRuns({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const user = await currentUser()
  const all = (await searchParams).all === '1'
  const [items, setup] = await Promise.all([testLibrary(user.id), testSetup(user.id)])
  const every = await runLines({ userId: user.id }, items)
  const runs = all ? every : every.slice(0, FIRST)

  return (
    <main className="wrap">
      {setup.runningId && <AutoRefresh />}
      <Crumb>Test runs</Crumb>
      <div className="ph" style={{ marginBottom: 14 }}><div><h1>Test runs</h1></div></div>
      <div className="ph" style={{ alignItems: 'center' }}>
        <p className="mute small" style={{ margin: 0, maxWidth: 640 }}>Each test run makes shorts from today’s trends. Open one to see its topics, shorts and checks, or start a new one.</p>
        <RunSetup {...setup} label="Run new test" />
      </div>
      {every.length === 0 ? (
        <div className="empty"><h3>No test runs yet</h3><p>Each test run shows here with how many shorts it made.</p><RunSetup {...setup} label="Start a test run" /></div>
      ) : (
        <div className="stack">
          {runs.map((r) => (
            <div key={r.id} className="card line runrow">
              <div className="grow">
                <b>Test run {r.number}</b>{r.id === every[0]!.id && <span className="pill dot" style={{ marginLeft: 8, padding: '2px 9px', fontSize: 11 }}>Latest</span>}
                <div className="small mute">{when(r.startedAt)}{r.sample ? ' · sample' : ''}</div>
              </div>
              <span className="small mute">{plural(r.shortCount, 'short')}</span>
              <span className={`pill dot ${r.tone}`}>{r.label}</span>
              <Link className="btn secondary" href={`/test/${r.id}`} aria-label={`Open test run ${r.number}`}>Open</Link>
            </div>))}
          {every.length > runs.length && <p className="small mute" style={{ margin: '4px 0 0' }}>Showing {runs.length} of {every.length} runs. <Link href="?all=1" style={{ color: 'var(--ink)', textDecoration: 'underline', fontWeight: 600 }}>Show {every.length - runs.length} more</Link></p>}
        </div>)}
    </main>
  )
}
