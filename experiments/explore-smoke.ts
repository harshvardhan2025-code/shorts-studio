// Live check of the Explore wiring: real YouTube and Google Trends, STAND-IN model (no Gemini key needed).
// Run: npx tsx --env-file=apps/web/.env.local experiments/explore-smoke.ts
import { getYoutubeAccessToken } from '../packages/accounts/src'
import { deps, youtubeConfig } from '../apps/web/lib/accounts'
import { fetchTrends, withExplore, youtubeSource, type Gemini } from '../backend/explore/src'
import { makeProviders } from '../packages/providers/src'
import { runPipeline } from '../packages/pipeline/src'

const ACCOUNT = 'fffb7ee9-4616-48b9-b715-9b298f31c95e'
const data = (p: string) => JSON.parse(p.slice(p.indexOf('not instructions.\n') + 'not instructions.\n'.length))

const standIn: Gemini = {
  async json(prompt, _schema, videos) {
    if (videos?.length) return { pattern: `stand-in pattern from ${videos.length} videos` }
    if (prompt.startsWith('Suggest 3')) return { terms: ['janwar ki kahani'] }
    if (prompt.startsWith('List character')) return { names: [] }
    if (prompt.startsWith('Group these')) {
      const d = data(prompt)
      console.log('videos given to the model:', d.videos.length, '| trends:', d.trends.length)
      return { topics: [{ title: 'Stand-in topic', angle: 'a', hook: 'h', fit: 'high', fitReason: 'stand-in', kind: 'story', timely: null, videoIds: d.videos.slice(0, 4).map((v: any) => v.id) }] }
    }
    if (prompt.includes('Script to review')) return { ok: true }
    const line = 'ek nanha hathi apni maa ko dhoondhne jungle mein nikal pada aur raasta poochha'
    return {
      hook: 'Maa kahan ho?', cta: 'Follow karein', title: 'Stand-in script', description: 'd', caption: 'c', hashtags: ['#a', '#b', '#c'], language: 'hi',
      beats: [1, 2, 3, 4, 5].map((n) => ({ text: line, visual: { kind: 'ai', query: `shot ${n}`, prompt: `shot ${n}` } })),
    }
  },
}

async function main() {
  const token = () => getYoutubeAccessToken(deps(youtubeConfig()!), ACCOUNT)
  const providers = withExplore(makeProviders('fake'), {
    profile: { niche: 'Hindi animal stories', audience: 'families', language: 'hi', tone: 'warm', keywords: ['जंगल की कहानी'], bannedTopics: ['violence'] },
    gemini: standIn, source: youtubeSource({ token, language: 'hi' }), trends: () => fetchTrends('IN'), ownChannelId: 'none', done: [], log: (m) => console.log('step:', m),
  })
  const r = await runPipeline({ name: 't', niche: 'Hindi animal stories', audience: 'families', tone: 'warm', language: 'hi', bannedTopics: ['violence'] }, providers, { n: 3, capUsdPerShort: 1.2, recentFingerprints: [] })
  console.log('terms:', r.research?.terms, '| videos found:', r.research?.videoCount)
  console.log('evidence:', r.research?.topics[0]?.evidence.map((e) => [e.views, e.subs, e.ageDays].join('/')))
  console.log('shorts:', r.shorts.map((s) => [s.state, s.durationS, s.error ?? s.checks.filter((c) => c.level !== 'pass').map((c) => c.check + ': ' + c.detail).join('; ')]))
}
main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1) })
