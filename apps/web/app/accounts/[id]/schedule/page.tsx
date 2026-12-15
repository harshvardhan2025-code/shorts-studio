import { redirect } from 'next/navigation'

// Scheduling now lives on the Shorts page (Ready to schedule tab). This keeps old links working.
export default async function SchedulePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ run?: string }> }) {
  const { id } = await params
  const { run } = await searchParams
  redirect(`/accounts/${id}/shorts${run ? `?run=${encodeURIComponent(run)}` : ''}`)
}
