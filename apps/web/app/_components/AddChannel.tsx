'use client'
import { useState } from 'react'
import { Dialog } from './ui'
import { InstagramLogo, YouTubeLogo } from './BrandIcons'

/** "Add channel": pick a platform. YouTube links now; Instagram is listed as coming soon. */
export function AddChannel({ configured }: { configured: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn secondary" onClick={() => setOpen(true)}>Add channel</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add a channel">
        <div className="pick">
          <div className="pick-row">
            <div className="brand-tile yt"><YouTubeLogo size={26} /></div>
            <div className="grow"><b>YouTube</b><div className="small mute">Fill in the profile from your channel and upload the shorts you choose.</div></div>
            {configured ? <a className="btn" href="/api/oauth/youtube/start">Connect</a> : <button className="btn" disabled title="Google access is not set up on this server">Connect</button>}
          </div>
          <div className="pick-row off">
            <div className="brand-tile ig"><InstagramLogo /></div>
            <div className="grow"><b>Instagram</b><div className="small mute">Post Reels to a Creator or Business account.</div></div>
            <span className="pill plain dashed">Coming soon</span>
          </div>
        </div>
      </Dialog>
    </>)
}
