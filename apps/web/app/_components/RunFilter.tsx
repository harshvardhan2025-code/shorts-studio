'use client'
import { useRouter } from 'next/navigation'

/** "All runs" dropdown on the Shorts page. It keeps the chosen tab and changes the address, so the list stays a server page. */
export function RunFilter({ base, tab, run, runs }: { base: string; tab: string; run: string; runs: number[] }) {
  const router = useRouter()
  const go = (r: string) => {
    const q = new URLSearchParams()
    if (tab !== 'ready') q.set('tab', tab)
    if (r) q.set('run', r)
    router.push(`${base}/shorts${q.size ? `?${q}` : ''}`)
  }
  return (
    <select className="runsel" value={run} onChange={(e) => go(e.target.value)} aria-label="Show shorts from">
      <option value="">All runs</option>
      {runs.map((n) => <option key={n} value={String(n)}>Run {n}</option>)}
    </select>
  )
}
