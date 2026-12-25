export * from './types'
export * from './meter'
export * from './fakes'
import type { Providers } from './types'
import { makeFakeProviders } from './fakes'

/** The placeholder providers every run starts from. Real topics, scripts, voice and pictures are swapped in on top when their keys are set. */
export function makeProviders(): Providers {
  return makeFakeProviders()
}
export * from './sample-video'
export * from './ffmpeg-find'
