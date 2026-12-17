// Throwaway: print title and description for given video ids. Read-only.
import { getYoutubeAccessToken } from '../packages/accounts/src'
import { deps, youtubeConfig } from '../apps/web/lib/accounts'

async function main() {
  const token = await getYoutubeAccessToken(deps(youtubeConfig()!), 'fffb7ee9-4616-48b9-b715-9b298f31c95e')
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${process.argv[2]}`, { headers: { authorization: `Bearer ${token}` } })
  const json: any = await res.json()
  if (!res.ok) throw new Error(json.error?.message)
  for (const v of json.items) console.log(`\n== ${v.id}\n${v.snippet.title}\n${v.snippet.description.slice(0, 900)}`)
}
main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1) })
