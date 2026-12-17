// One tiny structured call per model. Each call uses that model's free quota.
// Usage: node --env-file=apps/web/.env.local experiments/probe-models.cjs model... [--video]
const args = process.argv.slice(2)
const video = args.includes('--video')
;(async () => {
  for (const model of args.filter((a) => a !== '--video')) {
    const input = [{ type: 'text', text: video ? 'Say in a few words what this video shows.' : 'Say ok.' }]
    if (video) input.push({ type: 'video', uri: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' })
    const started = Date.now()
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST', signal: AbortSignal.timeout(120000),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY, 'api-revision': '2026-05-20' },
      body: JSON.stringify({ model, input, response_format: { type: 'text', mime_type: 'application/json', schema: { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] } } }),
    })
    const body = await res.json().catch(() => ({}))
    const text = (body.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).map((c) => c.text ?? '').join('')
    console.log(model, res.status, `${Date.now() - started}ms`, res.ok ? text.trim() : (body.error?.message ?? '').slice(0, 200))
  }
})()
