import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ReconnectNeeded, fetchVideoStatuses, getYoutubeAccessToken, uploadYoutubeVideo } from '@shorts/accounts'
import { getPost, listPosts, sharedDb, updatePost, type Post } from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { deps, youtubeConfig } from './accounts'

const reason = (e: unknown) => (e instanceof ReconnectNeeded ? 'YouTube access expired. Reconnect the channel, then retry.' : e instanceof Error ? e.message : String(e))

/** Upload one post to YouTube (private + publish time). Never throws: the outcome is stored on the post. */
export async function uploadPost(accountId: string, postId: string): Promise<void> {
  const db = sharedDb()
  try {
    const cfg = youtubeConfig()
    if (!cfg) throw new Error('Google access is not configured.')
    const post = await getPost(db, accountId, postId)
    if (!post) return
    await updatePost(db, postId, { status: 'uploading', error: null })
    const file = new Uint8Array(await readFile(join(videoDir(), post.videoFile)))
    const token = await getYoutubeAccessToken(deps(cfg), accountId)
    const id = await uploadYoutubeVideo(token, { file, title: post.title, description: post.description, hashtags: post.hashtags, publishAt: post.publishAt, aiGenerated: post.aiGenerated })
    await updatePost(db, postId, { status: 'scheduled', platformVideoId: id })
  } catch (e) {
    await updatePost(db, postId, { status: 'failed', error: reason(e) })
  }
}

/**
 * Compare our posts with what is on YouTube: a video the owner deleted in Studio becomes "deleted_on_platform",
 * and one that went public becomes "published". Best effort: if YouTube cannot be reached the list is returned as is.
 */
export async function syncPosts(accountId: string): Promise<Post[]> {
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
      if (next !== p.status) await updatePost(db, p.id, { status: next })
    }
    return await listPosts(db, accountId)
  } catch {
    return posts
  }
}
