import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { ShortInput } from '@shorts/db'
import type { Short } from '@shorts/pipeline'
import { videoDir } from '@shorts/providers'

/** A pipeline short as it is stored in the library. `file` is the name inside the video folder. */
export function shortRow(s: Short, file: string | undefined): ShortInput {
  return {
    title: s.script?.title ?? s.topic.title, topicTitle: s.topic.title, state: s.state, hook: s.script?.hook ?? '', description: s.script?.description ?? '',
    hashtags: s.script?.hashtags ?? [], aiGenerated: s.aiGenerated, durationS: s.durationS, costUsd: s.costUsd, checks: s.checks, error: s.error,
    videoFile: file && existsSync(join(videoDir(), file)) ? file : undefined,
    script: s.script as unknown as Record<string, unknown> | undefined, topic: { ...s.topic, pro: !!s.pro } as unknown as Record<string, unknown>,
  }
}
