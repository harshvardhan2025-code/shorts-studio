export * from './types'
export * from './meter'
export * from './fakes'
import type { Providers } from './types'
import { makeFakeProviders } from './fakes'

export function makeProviders(mode: 'fake' | 'real' = 'fake'): Providers {
  if (mode === 'fake') return makeFakeProviders()
  throw new Error('Real providers are not implemented yet (plan Task 5). Use PROVIDERS=fake.')
}
export * from './sample-video'
