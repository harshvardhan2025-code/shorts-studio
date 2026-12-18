import { fileURLToPath } from 'node:url'

/** @type {import('next').NextConfig} */
export default {
  // A second server (e.g. for testing) can use its own build folder so it does not clash with the running one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The old pages under their new names.
  redirects: async () => [
    { source: '/accounts/:id/pipeline', destination: '/accounts/:id/runs', permanent: false },
    { source: '/accounts/:id/topics', destination: '/accounts/:id/runs', permanent: false },
    { source: '/accounts/:id/schedule', destination: '/accounts/:id/shorts', permanent: false },
  ],
  // The workspace packages (@shorts/*) are TypeScript source, so Next compiles them along with the app.
  transpilePackages: ['@shorts/accounts', '@shorts/core', '@shorts/db', '@shorts/explore', '@shorts/pipeline', '@shorts/providers', '@shorts/video'],
  // postgres is loaded from node_modules at runtime, not bundled.
  serverExternalPackages: ['postgres'],
  // The repo root, where the lockfile is: tells Next this app is part of a monorepo.
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
}
