import { redirect } from 'next/navigation'
import { findUser } from '@/lib/session'
import { AuthCard } from './AuthCard'

export const dynamic = 'force-dynamic'

/** Public landing page: one centred card to log in or create an account, with Google or email. */
export default async function Welcome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await findUser()) redirect('/')
  const { error } = await searchParams
  return (
    <main className="auth">
      <AuthCard error={error} />
    </main>
  )
}
