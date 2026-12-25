import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'

// In dev, Next blocks its scripts for any origin but localhost, so on a phone or another laptop the page loads but
// nothing on it works. Allow this machine's own LAN addresses (they change with the network), plus DEV_ORIGINS
// (comma-separated hostnames) for anything else.
const lanAddresses = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address)
const devOrigins = [...lanAddresses, ...(process.env.DEV_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)]

/** @type {import('next').NextConfig} */
export default {
  allowedDevOrigins: devOrigins,
  // A second server (e.g. for testing) can use its own build folder so it does not clash with the running one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The old pages under their new names.
  redirects: async () => [
    { source: '/accounts/:id/pipeline', destination: '/accounts/:id/runs', permanent: false },
    { source: '/accounts/:id/topics', destination: '/accounts/:id/runs', permanent: false },
    { source: '/accounts/:id/schedule', destination: '/accounts/:id/shorts', permanent: false },
  ],
  // The workspace packages (@shorts/*) are TypeScript source, so Next compiles them along with the app.
  transpilePackages: ['@shorts/accounts', '@shorts/core', '@shorts/db', '@shorts/explore', '@shorts/pipeline', '@shorts/prompts', '@shorts/providers', '@shorts/video'],
  // postgres is loaded from node_modules at runtime, not bundled.
  serverExternalPackages: ['postgres'],
  // The repo root, where the lockfile is: tells Next this app is part of a monorepo.
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
}
