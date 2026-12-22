import { notFound } from 'next/navigation'
import { currentUser } from '@/lib/accounts'
import { testLibrary } from '@/lib/test-runs'
import { AutoRefresh } from '../../../_components/AutoRefresh'
import { ShortScreen } from '../../../accounts/[id]/shorts/[shortId]/ShortScreen'

export const dynamic = 'force-dynamic'

/** One test short: watch, see its checks and script, download. */
export default async function TestShort({ params }: { params: Promise<{ shortId: string }> }) {
  const { shortId } = await params
  const user = await currentUser()
  const items = await testLibrary(user.id)
  const item = items.find((i) => i.id === shortId)
  if (!item) notFound()
  const siblings = items.filter((i) => i.runId === item.runId).reverse()
  const at = siblings.findIndex((i) => i.id === item.id)
  return (
    <main className="wrap">
      {item.status === 'remaking' && <AutoRefresh />}
      <ShortScreen key={item.id} item={item} prevId={siblings[at - 1]?.id ?? null} nextId={siblings[at + 1]?.id ?? null}
        connected={false} channel="" total={siblings.length} position={at + 1} language="English" />
    </main>)
}
