// Live Explore run with the real Gemini model and the saved profile. Saves nothing.
// Run: npx tsx --env-file=apps/web/.env.local experiments/explore-live.ts
import { writeFileSync } from 'node:fs'
import { getOwnedAccount, ensureUser, sharedDb } from '../packages/db/src'
import { exploreWrapper } from '../apps/web/lib/explore'
import { makeProviders } from '../packages/providers/src'
import { runPipeline } from '../packages/pipeline/src'

async function main() {
  const db = sharedDb()
  const user = await ensureUser(db, process.env.LOCAL_USER_EMAIL ?? 'local@dev')
  const account = (await getOwnedAccount(db, user.id, 'fffb7ee9-4616-48b9-b715-9b298f31c95e'))!
  const wrap = exploreWrapper(account, [])
  if (!wrap) throw new Error('Explore is off: no key or Google settings')
  const p = account.profile
  const t0 = Date.now()
  const r = await runPipeline(
    { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language: p.language === 'hi' ? 'hi' : 'en', bannedTopics: p.bannedTopics },
    wrap(makeProviders('fake'), (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s step:`, m)),
    { n: 1, capUsdPerShort: 1.2, recentFingerprints: [], log: (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, m) },
  )
  writeFileSync('experiments/spike-result-live.json', JSON.stringify(r, null, 2))
  const x = r.research!
  console.log('terms:', x.terms, 'names:', x.names, 'videos:', x.videoCount, 'notes:', x.notes)
  for (const t of x.topics.slice(0, 6)) console.log([t.confidence, t.channels, t.kind, t.timely, t.title].join(' | '))
  console.log('pattern:', x.pattern)
  for (const s of r.shorts) console.log(s.state, s.durationS, s.error ?? '', s.checks.filter((c) => c.level !== 'pass'), JSON.stringify(s.script, null, 1))
}
main().then(() => process.exit(0), (e) => { console.error('FAILED:', e.message); process.exit(1) })
