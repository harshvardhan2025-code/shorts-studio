import { networkInterfaces } from 'node:os'
import { publicUrl } from './public-url'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '::ffff:127.0.0.1'])
const ownAddresses = () => new Set(Object.values(networkInterfaces()).flat().filter(Boolean).map((a) => a!.address))

/**
 * Google sends the browser back to one fixed address (GOOGLE_REDIRECT_URI, e.g. http://localhost:3100/...), and the
 * state cookie set before leaving only exists on the address the sign-in started from. Started from 127.0.0.1 or the
 * LAN address, the callback would find no cookie and fail with "session expired". So before going to Google, move to
 * the callback's own address. A localhost callback cannot work from another device (localhost is that device), so
 * say so instead of sending the person to a page that will not load.
 */
export function oauthHostCheck(req: Request, redirectUri: string, startPath: string): { redirect: URL } | { error: string } | null {
  const target = new URL(redirectUri)
  const here = publicUrl('/', req)
  if (here.host === target.host) return null
  if (LOOPBACK.has(target.hostname)) {
    // Who is asking: the forwarded address when the server sets one, otherwise judge by the address typed.
    const from = req.headers.get('x-forwarded-for')?.split(',')[0].trim()
    const mine = from ? LOOPBACK.has(from) || ownAddresses().has(from.replace(/^::ffff:/, '')) : LOOPBACK.has(here.hostname) || ownAddresses().has(here.hostname)
    if (!mine) return { error: `Google sign-in only works on the computer running the server (it returns to ${target.host}). On this device, sign in with your password.` }
  }
  return { redirect: new URL(startPath, target.origin) }
}
