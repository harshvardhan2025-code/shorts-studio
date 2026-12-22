import { remakeLabel } from './remake-progress'
import { existsSync } from 'node:fs'
import { isLocked, suggestSlots } from '@shorts/core'
import { listPosts, listShorts, sharedDb, type AccountWithProfile, type Post } from '@shorts/db'
import { allRuns } from './runs'
import { videoPath } from './publish'
import type { LibItem, PostView } from '@/app/_lib/types'

const postView = (p: Post): PostView => ({
  id: p.id, status: p.status, publishAt: p.publishAt.toISOString(), platformVideoId: p.platformVideoId, error: p.error, delayed: p.delayed,
  locked: isLocked(p.status, p.publishAt),
})

/** True when a post has, or will have, the short on the platform. */
const holds = (p: Post) => p.status !== 'failed' && p.status !== 'deleted_on_platform'

/** Every short of a channel with its state in words, newest first. */
export async function library(account: AccountWithProfile): Promise<LibItem[]> {
  const db = sharedDb()
  const [rows, posts, runs] = await Promise.all([listShorts(db, account.id), listPosts(db, account.id), allRuns(account.id)])
  const runNo = new Map(runs.map((r) => [r.id, r.number]))
  const items = rows.map((s): LibItem => {
    // The newest failed upload of a short nothing else holds: shown so it can be retried.
    const failed = s.post ? undefined : posts.filter((p) => p.generatedShortId === s.id && p.status === 'failed').at(-1)
    const post = s.post ?? failed ?? null
    const [status, label, tone]: [LibItem['status'], string, LibItem['tone']] =
      s.state === 'remaking' ? ['remaking', remakeLabel(s.id), '']
      : s.state === 'failed' ? ['failed', 'Could not be made', 'bad']
      : s.state !== 'ready' ? ['attention', 'Needs attention', 'warn']
      : failed ? ['attention', 'Upload failed', 'bad']
      : !post ? ['ready', 'Ready to schedule', '']
      : post.status === 'published' ? ['published', 'Published', 'ok']
      : post.status === 'uploading' ? ['scheduled', 'Uploading', '']
      : ['scheduled', post.delayed ? 'Scheduled, delayed a day' : 'Scheduled', 'ok']
    return {
      id: s.id, accountId: account.id, runId: s.runId, runNumber: runNo.get(s.runId) ?? null, sample: s.sample,
      title: s.title, topicTitle: s.topicTitle, hook: s.hook, description: s.description, hashtags: s.hashtags,
      script: (s.script as LibItem['script']) ?? null, durationS: s.durationS, aiGenerated: s.aiGenerated,
      checks: s.checks as LibItem['checks'], error: s.error, createdAt: s.createdAt.toISOString(),
      videoFile: s.videoFile && existsSync(videoPath(s.videoFile)) ? s.videoFile : null,
      status, label, tone, post: post ? postView(post) : null, suggested: null,
    }
  })
  const ready = items.filter((i) => i.status === 'ready')
  const slots = suggestSlots(ready.length, account.profile.schedule.cadencePerWeek, posts.filter(holds).map((p) => p.publishAt))
  // Slots follow the list, so times run forward down the screen.
  ;ready.forEach((s, i) => { s.suggested = slots[i]!.toISOString() })
  return items
}
