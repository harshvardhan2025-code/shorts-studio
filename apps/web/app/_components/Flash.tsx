'use client'
import { useState } from 'react'

/** A dismissible message banner. */
export function Flash({ ok = true, children }: { ok?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  if (!open) return null
  return <div className={'banner ' + (ok ? 'ok' : 'bad')} role="status"><span>{children}</span><button className="x" onClick={() => setOpen(false)} aria-label="Dismiss">×</button></div>
}
