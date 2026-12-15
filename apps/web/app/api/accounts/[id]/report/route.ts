import { NextResponse } from 'next/server'
import { ReconnectNeeded, fetchChannelVideos, getYoutubeAccessToken, refreshYoutubeInfo } from '@shorts/accounts'
import { analyzeChannel } from '@shorts/core'
import { renderChannelReport } from '@shorts/report'
import { deps, ownedAccount, youtubeConfig } from '@/lib/accounts'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** PDF analysis of one connected YouTube channel, built from live API data. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  const cfg = youtubeConfig()
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (account.platform !== 'youtube' || !cfg) return NextResponse.json({ error: 'Reports are only available for connected YouTube channels.' }, { status: 409 })
  try {
    const d = deps(cfg)
    const acct = await refreshYoutubeInfo(d, account.id)
    const videos = await fetchChannelVideos(await getYoutubeAccessToken(d, account.id), 50)
    const pdf = await renderChannelReport(analyzeChannel({ ...acct.info, handle: acct.handle ?? undefined }, videos))
    const name = acct.info.title.replace(/[^\w-]+/g, '_').slice(0, 40) || 'channel'
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="youtube-analysis-${name}-${new Date().toISOString().slice(0, 10)}.pdf"`,
        'cache-control': 'no-store',
      },
    })
  } catch (e) {
    const reconnect = e instanceof ReconnectNeeded
    return NextResponse.json({ error: reconnect ? 'YouTube access expired. Please reconnect.' : 'Could not build the report.' }, { status: reconnect ? 401 : 502 })
  }
}
