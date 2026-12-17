/** Next runs this once when the server starts. SCHEDULER=off disables publishing on this machine. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.SCHEDULER !== 'off') {
    const { startScheduler } = await import('./lib/scheduler')
    void startScheduler()
  }
}
