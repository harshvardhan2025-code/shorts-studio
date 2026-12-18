/**
 * Absolute URL for a redirect, on the address the browser used. Behind a host such as Railway,
 * `req.url` shows the server's own bind address (0.0.0.0:8080), so the forwarded headers win.
 */
export function publicUrl(path: string, req: { url: string; headers: Headers }): URL {
  const own = new URL(req.url)
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(',')[0].trim()
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim() || own.protocol.replace(':', '')
  if (!host || host.startsWith('0.0.0.0')) return new URL(path, own)
  return new URL(path, `${proto}://${host}`)
}
