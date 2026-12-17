'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const ITEMS = [
  ['', 'Overview'], ['/profile', 'Profile'], ['/runs', 'Runs'], ['/shorts', 'Shorts'], ['/calendar', 'Calendar'], ['/analytics', 'Analytics'],
] as const

export function Nav({ id, profileIncomplete }: { id: string; profileIncomplete: boolean }) {
  const path = usePathname()
  const base = `/accounts/${id}`
  return (
    <nav className="nav" aria-label="Channel">
      {ITEMS.map(([sub, label]) => {
        const href = base + sub
        const on = sub === '' ? path === base : path.startsWith(href)
        return (
          <Link key={sub} href={href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
            {label}{sub === '/profile' && profileIncomplete && <span className="flag">Needed</span>}
          </Link>)
      })}
    </nav>
  )
}
