import { notFound } from 'next/navigation'
import { ownedAccount } from '@/lib/accounts'
import { library } from '@/lib/library'
import { AutoRefresh } from '../../../../_components/AutoRefresh'
import { ShortScreen } from './ShortScreen'

export const dynamic = 'force-dynamic'

export default async function ShortPage({ params }: { params: Promise<{ id: string; shortId: string }> }) {
  const { id, shortId } = await params
  const { account } = await ownedAccount(id)
  if (!account) notFound()
  const items = await library(account)
  const item = items.find((i) => i.id === shortId)
  if (!item) notFound()
  // Previous and next walk the run's shorts in the order they were made.
  const siblings = items.filter((i) => i.runId === item.runId).reverse()
  const at = siblings.findIndex((i) => i.id === item.id)
  return (
    <>
      {(item.status === 'remaking' || item.post?.status === 'uploading') && <AutoRefresh />}
      <ShortScreen key={item.id} item={item} prevId={siblings[at - 1]?.id ?? null} nextId={siblings[at + 1]?.id ?? null}
        connected={account.status === 'connected'} channel={account.title} total={siblings.length} position={at + 1} language={account.profile.language === 'hi' ? 'Hindi' : 'English'} />
    </>
  )
}
