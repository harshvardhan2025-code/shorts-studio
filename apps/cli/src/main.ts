import { mkdirSync, writeFileSync } from 'node:fs'
import { makeProviders } from '@shorts/providers'
import { runPipeline, type Profile } from '@shorts/pipeline'

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? process.argv[i + 1]! : d
}
const mode = (process.env.PROVIDERS ?? 'fake') as 'fake' | 'real'
const profile: Profile = {
  name: arg('name', 'My Channel'), niche: arg('niche', 'budget student cooking'), audience: arg('audience', 'students'),
  tone: arg('tone', 'friendly'), language: arg('lang', 'en') as 'en' | 'hi', bannedTopics: [],
}
const res = await runPipeline(profile, makeProviders(mode), {
  n: Number(arg('n', '3')), capUsdPerShort: Number(process.env.MAX_USD_PER_SHORT ?? 1.2),
  recentFingerprints: [], log: (m) => console.log(' -', m),
})
mkdirSync('data', { recursive: true })
writeFileSync('data/last-run.json', JSON.stringify(res, null, 2))
console.log(`\n${res.topics.length} topics -> ${res.shorts.length} shorts`)
for (const s of res.shorts) {
  console.log(`${s.id}: ${s.state}  ${s.durationS ?? '-'}s  $${s.costUsd}  ai=${s.aiGenerated}  ${s.topic.title}`)
}

