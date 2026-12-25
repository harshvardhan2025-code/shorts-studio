/** Next runs this once when the server starts. SCHEDULER=off disables publishing on this machine. */
export async function register() {
  // The check must wrap the imports: Next removes Node-only code from the edge build by reading this condition.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Open the database connections now. Each new one costs about 0.4 s (network and TLS), and the first click after a start would pay for several.
    void import('./lib/warm').then((m) => m.warmDatabase()).catch((e) => console.error('database warm-up:', e instanceof Error ? e.message : e))
    // Say now, not after a paid run, when ffmpeg is missing or cannot draw captions.
    void import('@shorts/providers').then((m) => m.ffmpegChoice()).then((c) => {
      if (c.problem) console.warn(`ffmpeg: ${c.problem} Video generation is off until this is fixed.`)
      else console.log(`ffmpeg: using ${c.ffmpeg} (captions ok)`)
    }).catch((e) => console.error('ffmpeg check:', e instanceof Error ? e.message : e))
    if (process.env.SCHEDULER !== 'off') {
      const { startScheduler } = await import('./lib/scheduler')
      void startScheduler()
    }
  }
}
