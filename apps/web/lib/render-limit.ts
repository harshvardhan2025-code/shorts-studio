import type { Providers } from '@shorts/providers'

/**
 * At most MAX_RENDERS videos are assembled at once on this server (default 1). One render peaks near 500 MB, and the
 * smallest Railway plan has 1 GB for everything, so two at once can get ffmpeg killed. A render that starts while
 * others are running waits its turn. Only the ffmpeg step waits; topics, scripts, voice and pictures run freely.
 *
 * Temporary: it lives in this process's memory, so it only works with one server and is lost on a restart.
 * Remove it when renders move to a worker with a real queue (docs/TODO.md).
 */
const g = globalThis as unknown as { __renders?: { running: number; waiting: (() => void)[] } }
const state = (g.__renders ??= { running: 0, waiting: [] })
const limit = () => Math.max(1, Number(process.env.MAX_RENDERS) || 1)

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (state.running >= limit()) await new Promise<void>((go) => state.waiting.push(go))
  else state.running++
  try { return await work() } finally {
    // Hand the slot straight to the next in line, so it is never free for a moment.
    const next = state.waiting.shift()
    if (next) next(); else state.running--
  }
}

export function limitRenders(p: Providers): Providers {
  const inner = p.renderer
  return { ...p, renderer: { ...inner, render: (input) => slot(() => inner.render(input)) } }
}
