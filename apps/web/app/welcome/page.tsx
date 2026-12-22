import { redirect } from 'next/navigation'
import { findUser } from '@/lib/session'
import { PasswordForm } from './PasswordForm'

export const dynamic = 'force-dynamic'

export default async function Welcome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await findUser()) redirect('/')
  const { error } = await searchParams
  return (
    <main className="hero">
      <div>
        {error && <div className="banner bad">{error}</div>}
        <h1>Shorts that go out on schedule, made from what is working now.</h1>
        <p>Connect your channel, and we find topics that work, make the shorts, and wait for you to pick which ones go out.</p>
        <div className="btns" style={{ marginTop: 24 }}>
          <a className="btn lg" href="/api/auth/google/start">Create free account</a>
          <a className="btn secondary lg" href="/api/auth/google/start">Log in</a>
        </div>
        <PasswordForm />
        <p className="small" style={{ marginTop: 14 }}>Sign up and get 1 free credit. Try a test run on today’s trends, no channel needed.</p>
        <p className="tiny" style={{ marginTop: 16 }}>Sign in with Google, or with an email and password. By continuing you agree to the Terms and Privacy Policy (pages coming soon). Instagram sign-in is coming soon.</p>
      </div>
      <div className="example" aria-hidden="true"><div>Example short<br />28 sec · 9:16</div></div>
    </main>
  )
}
