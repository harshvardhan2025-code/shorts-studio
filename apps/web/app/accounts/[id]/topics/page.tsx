import { redirect } from 'next/navigation'

// Topics are shown in the Pipeline's Discover step. This keeps old links working.
export default async function TopicsPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/accounts/${(await params).id}/pipeline?step=0`)
}
