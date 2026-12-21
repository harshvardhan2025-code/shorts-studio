'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Dialog } from './ui'

/**
 * Shown once. After sign-up (no channel yet): screen 02b, with the choice to link a channel or start a test run.
 * After linking a channel by someone who had no credit yet: the same credit, with a way to set the channel up.
 */
export function GiftDialog({ accountId, title, balance, basicShorts, canConnect }: { accountId?: string; title?: string; balance: number; basicShorts?: number; canConnect?: boolean }) {
  const [open, setOpen] = useState(true)
  function close() { setOpen(false); window.history.replaceState(null, '', '/') }
  const signup = !accountId
  return (
    <Dialog open={open} onClose={close} title={signup ? 'Account created' : 'Free credit added'}>
      <div className="gift">
        <div className="big">+1</div>
        <h3>You got 1 free credit</h3>
        <p className="mute">Your balance is now {balance.toFixed(2)} credits. One per account. It does not expire.{signup && basicShorts ? ` Enough for about ${basicShorts} Basic shorts.` : ''}</p>
        {signup ? (
          <div className="btns" style={{ justifyContent: 'center' }}>
            {canConnect ? <a className="btn secondary" href="/api/oauth/youtube/start">Link a channel</a> : <button type="button" className="btn secondary" disabled>Link a channel</button>}
            <Link className="btn" href="/?test=1" onClick={() => setOpen(false)}>Start a test run</Link>
          </div>
        ) : (
          <div className="btns" style={{ justifyContent: 'center' }}>
            <Link className="btn secondary" href="/usage">See credits</Link>
            <Link className="btn" href={`/accounts/${accountId}/profile?connected=1`}>Set up {title}</Link>
          </div>
        )}
      </div>
    </Dialog>
  )
}
