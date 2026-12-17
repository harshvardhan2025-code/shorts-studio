'use client'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** Reloads the page's server data while something is still being worked on. */
export function AutoRefresh({ ms = 4000 }: { ms?: number }) {
  const router = useRouter()
  useEffect(() => {
    const t = setInterval(() => router.refresh(), ms)
    return () => clearInterval(t)
  }, [router, ms])
  return null
}
