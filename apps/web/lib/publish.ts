import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ReconnectNeeded, fetchVideoStatuses, fetchVideoViews, getYoutubeAccessToken, uploadYoutubeVideo } from '@shorts/accounts'
import { getPost, listPosts, notify, recordViews, sharedDb, updatePost, type Post } from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { deps, youtubeConfig } from './accounts'

const reason = (e: unknown) => (e instanceof ReconnectNeeded ? 'YouTube access expired. Reconnect the channel, then retry.' : e instanceof Error ? e.message : String(e))

export const videoPath = (file: string) => join(videoDir(), file)

export const notifyAccess = (userId: string, accountId: string) => notify(sharedDb(), userId, {
  kind: 'access', title: 'YouTube access expired', detail: 'Scheduled shorts are paused until you reconnect.',
  actionLabel: 'Reconnect YouTube', href: '/api/oauth/youtube/start', dedupeKey: `access:${accountId}:${new Date().toISOString().slice(0, 10)}`,
})

export const notifyPosted = (userId: string, post: Pick<Post, 'id' | 'title' | 'connectedAccountId'>) => notify(sharedDb(), userId, {
  kind: 'posted', title: 'Posted on YouTube', detail: `"${post.title}" is now public.`,
  actionLabel: 'See analytics', href: `/accounts/${post.connectedAccountId}/analytics`, dedupeKey: `posted:${post.id}`,
})

/**
 * Upload one post (already marked "uploading"). With its time still ahead it goes up private with a publish time;
 * otherwise it goes out at once. Never throws: the outcome is stored on the post.
 */
export async function uploadPost(userId: string, accountId: string, postId: string): Promise<void> {
  const db = sharedDb()
  const post = await getPost(db, accountId, postId)
  if (!post) return
  try {
    const cfg = youtubeConfig()
    if (!cfg) throw new Error('Google access is not configured.')
    await updatePost(db, postId, { status: 'uploading', error: null })
    const file = new Uint8Array(await readFile(videoPath(post.videoFile)))
    const token = await getYoutubeAccessToken(deps(cfg), accountId)
    const later = post.publishAt.getTime() > Date.now() + 90_000
    const id = await uploadYoutubeVideo(token, { file, title: post.title, description: post.description, hashtags: post.hashtags, publishAt: later ? post.publishAt : undefined, aiGenerated: post.aiGenerated })
    await updatePost(db, postId, { status: later ? 'scheduled' : 'published', platformVideoId: id, ...(later ? {} : { publishAt: new Date() }) })
    if (!later) await notifyPosted(userId, post)
  } catch (e) {
    if (e instanceof ReconnectNeeded) {
      // Waits in the queue and goes out after the channel is reconnected.
      await updatePost(db, postId, { status: 'queued', error: 'Paused until YouTube is reconnected.' })
      await notifyAccess(userId, accountId)
    } else if (/YouTube limit reached/.test(reason(e))) {
      const next = new Date(Math.max(post.publishAt.getTime(), Date.now()) + 86400_000)
      await updatePost(db, postId, { status: 'queued', publishAt: next, delayed: true, error: 'YouTube limits uploads per day, so this goes out a day later.' })
    } else {
      await updatePost(db, postId, { status: 'failed', error: reason(e) })
    }
  }
}

/**
 * Compare our posts with what is on YouTube (a video deleted in Studio, or one that went public) and save the view
 * counts of public ones. Best effort: if YouTube cannot be reached the list is returned as it is.
 */
export async function syncPosts(userId: string, accountId: string): Promise<Post[]> {
  const db = sharedDb()
  const posts = await listPosts(db, accountId)
  const live = posts.filter((p) => p.platformVideoId && (p.status === 'scheduled' || p.status === 'published'))
  const cfg = youtubeConfig()
  if (!live.length || !cfg) return posts
  try {
    const token = await getYoutubeAccessToken(deps(cfg), accountId)
    const remote = await fetchVideoStatuses(token, live.map((p) => p.platformVideoId!))
    for (const p of live) {
      const r = remote.get(p.platformVideoId!)
      const next = !r ? 'deleted_on_platform' : r.privacyStatus === 'public' ? 'published' : 'scheduled'
      if (next === p.status) continue
      await updatePost(db, p.id, { status: next })
      if (next === 'published') await notifyPosted(userId, p)
    }
    const shown = live.filter((p) => remote.get(p.platformVideoId!)?.privacyStatus === 'public')
    const views = await fetchVideoViews(token, shown.map((p) => p.platformVideoId!))
    const day = new Date().toISOString().slice(0, 10)
    for (const p of shown) {
      const v = views.get(p.platformVideoId!)
      if (v) await recordViews(db, p.id, day, v.views, v.likes)
    }
    return await listPosts(db, accountId)
  } catch (e) {
    if (e instanceof ReconnectNeeded) await notifyAccess(userId, accountId)
    return posts
  }
}
