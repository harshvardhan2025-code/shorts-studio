'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Run } from './types'

/** Latest run for an account. Resumes polling if one is still running (e.g. after navigating between pages). */
export function useLatestRun(accountId: string) {
  const [run, setRun] = useState<Run | null>(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null }

  const follow = useCallback(async (id: string) => {
    const poll = async () => {
      const r: Run = await (await fetch(`/api/runs/${id}`, { cache: 'no-store' })).json()
      setRun(r)
      if (r.status !== 'running') stop()
      return r.status === 'running'
    }
    stop()
    if (await poll()) timer.current = setInterval(poll, 1200)
  }, [])

  useEffect(() => {
    let live = true
    void (async () => {
      const runs: { id: string }[] = await (await fetch(`/api/runs?accountId=${accountId}`, { cache: 'no-store' })).json()
      if (live && runs[0]) await follow(runs[0].id)
      if (live) setLoading(false)
    })()
    return () => { live = false; stop() }
  }, [accountId, follow])

  const start = useCallback(async () => {
    setError(''); setStarting(true)
    const res = await fetch('/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accountId }) })
    const j = await res.json()
    setStarting(false)
    if (!res.ok) { setError(j.error ?? 'Could not start the run.'); return }
    setRun(null); await follow(j.id)
  }, [accountId, follow])

  return { run, loading, starting, error, start, running: run?.status === 'running' }
}
