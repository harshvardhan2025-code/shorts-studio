import type { ReactNode } from 'react'

/** The small muted trail above a page heading, as in the design ("Hostel Kitchen · Runs"). */
export function Crumb({ children }: { children: ReactNode }) {
  return <div className="crumb">{children}</div>
}
