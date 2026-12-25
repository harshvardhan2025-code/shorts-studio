'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface ApiResult { ok: boolean; status: number; data: Record<string, any> }

export async function api(method: string, url: string, body?: unknown): Promise<ApiResult> {
  try {
    const res = await fetch(url, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) }
  } catch {
    return { ok: false, status: 0, data: { error: 'Could not reach the server.' } }
  }
}

/** One action at a time, with its error message. After success the page's server data is reloaded. */
export function useAction() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(method: string, url: string, body?: unknown): Promise<ApiResult> {
    setBusy(true); setError('')
    const r = await api(method, url, body)
    setBusy(false)
    if (r.ok) router.refresh()
    else setError(String(r.data.error ?? 'That did not work. Please try again.'))
    return r
  }
  return { busy, error, run, setError, router }
}

export function Dialog({ open, onClose, title, side = false, wide = false, children }: { open: boolean; onClose: () => void; title: ReactNode; side?: boolean; /** A wide form: settings in rows, summary beside them. */ wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className={side ? 'side-panel' : wide ? 'wide' : undefined} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      {open && (
        <>
          <div className="dh"><h2>{title}</h2><button type="button" className="btn subtle sm" onClick={onClose}>Close</button></div>
          {children}
        </>)}
    </dialog>
  )
}

export function Spin({ on }: { on: boolean }) {
  return on ? <span className="spin" aria-hidden /> : null
}

export function Banner({ tone = '', children }: { tone?: '' | 'ok' | 'warn' | 'bad'; children: ReactNode }) {
  return <div className={`banner ${tone}`} role="status">{children}</div>
}
