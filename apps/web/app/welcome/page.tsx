import { redirect } from 'next/navigation'
import { findUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

export default async function Welcome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await findUser()) redirect('/')
  const { error } = await searchParams
  return (
    <main className="hero">
      <div>
        {error && <div className="banner bad">{error}</div>}
        <h1>Shorts for your channel, made and checked for you.</h1>
        <p>Link your YouTube channel. The app finds topics, writes and makes each short, checks it, and waits for you to choose what goes out and when.</p>
        <div className="btns" style={{ marginTop: 24 }}>
          <a className="btn lg" href="/api/auth/google/start">Create free account with Google</a>
          <a className="btn secondary lg" href="/api/auth/google/start">Log in with Google</a>
        </div>
        <p className="tiny" style={{ marginTop: 16 }}>By continuing you agree to the Terms and Privacy Policy (pages coming soon). Sign-in with an email code is coming soon. Instagram is coming soon.</p>
      </div>
      <div className="card" style={{ justifySelf: 'center', width: '100%', maxWidth: 260 }}>
        <div className="player" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: 18, color: '#fff', maxWidth: 'none' }}>
          <b style={{ fontSize: 18 }}>3 dinners under ₹50</b>
          <span className="small" style={{ opacity: .8 }}>Example short</span>
        </div>
      </div>
    </main>
  )
}
