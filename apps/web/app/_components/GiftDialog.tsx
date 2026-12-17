'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Dialog } from './ui'

/** Shown once, right after the first channel is linked. */
export function GiftDialog({ accountId, title, balance }: { accountId: string; title: string; balance: number }) {
  const [open, setOpen] = useState(true)
  function close() { setOpen(false); window.history.replaceState(null, '', '/') }
  return (
    <Dialog open={open} onClose={close} title="Free credit added">
      <div className="gift">
        <div className="big">+1</div>
        <h3>You got 1 free credit</h3>
        <p className="mute">Your balance is now {balance.toFixed(2)} credits. One per account. It does not expire.</p>
        <div className="btns" style={{ justifyContent: 'center' }}>
          <Link className="btn secondary" href="/usage">See credits</Link>
          <Link className="btn" href={`/accounts/${accountId}/profile?connected=1`}>Set up {title}</Link>
        </div>
      </div>
    </Dialog>
  )
}
