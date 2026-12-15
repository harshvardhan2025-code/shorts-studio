'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const ITEMS = [
  { href: '', label: 'Overview', n: '' },
  { href: '/profile', label: 'Profile', n: '1' },
  { href: '/pipeline', label: 'Pipeline', n: '2' },
  { href: '/topics', label: 'Topics', n: '3' },
  { href: '/shorts', label: 'All generated', n: '4' },
  { href: '/schedule', label: 'Schedule', n: '5' },
]

export function Nav({ id, profileIncomplete }: { id: string; profileIncomplete: boolean }) {
  const path = usePathname()
  const base = `/accounts/${id}`
  return (
    <nav className="nav" aria-label="Account steps">
      {ITEMS.map((it, i) => {
        const href = base + it.href
        const on = it.href === '' ? path === base : path.startsWith(href)
        return (
          <span key={it.href} style={{ display: 'contents' }}>
            {i === 1 && <div className="sep" />}
            <Link href={href} className={on ? 'on' : ''}>
              {it.n && <span className="n">{it.n}</span>}{it.label}
              {it.href === '/profile' && profileIncomplete && <span className="dot" title="Profile needs a name and niche" />}
            </Link>
          </span>
        )
      })}
    </nav>
  )
}
