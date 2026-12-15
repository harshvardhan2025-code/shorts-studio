'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Run } from './types'

/**
 * One run of an account: the one given in `pinned`, otherwise the latest. Resumes polling if it is still running
 * (e.g. after navigating between pages).
 */
export function useLatestRun(accountId: string, pinned: string | null = null) {
  const [run, setRun] = useState<Run | null>(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null }

  const follow = useCallback(async (id: string) => {
    const poll = async () => {
      const res = await fetch(`/api/runs/${id}?accountId=${accountId}`, { cache: 'no-store' })
      if (!res.ok) { stop(); return false }
      const r: Run = await res.json()
      setRun(r)
      if (r.status !== 'running') stop()
      return r.status === 'running'
    }
    stop()
    if (await poll()) timer.current = setInterval(poll, 1200)
  }, [accountId])

  useEffect(() => {
    let live = true
    setLoading(true)
    void (async () => {
      let target = pinned
      if (!target) {
        const res = await fetch(`/api/runs?accountId=${accountId}`, { cache: 'no-store' })
        const runs: { id: string }[] = res.ok ? await res.json() : []
        target = runs[0]?.id ?? null
      }
      if (live && target) await follow(target)
      else if (live) setRun(null)
      if (live) setLoading(false)
    })()
    return () => { live = false; stop() }
  }, [accountId, pinned, follow])

  /** Starts a run. Resolves to the new run's id, or null if it could not start (the reason is in `error`). */
  const start = useCallback(async (): Promise<string | null> => {
    setError(''); setStarting(true)
    const res = await fetch('/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accountId }) })
    const j = await res.json()
    setStarting(false)
    if (!res.ok) { setError(j.error ?? 'Could not start the run.'); return null }
    setRun(null); await follow(j.id)
    return j.id as string
  }, [accountId, follow])

  return { run, loading, starting, error, start, running: run?.status === 'running' }
}
