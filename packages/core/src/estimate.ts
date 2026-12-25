import type { ShortSettings } from './settings'

/** About how long one short takes to make: Basic about 2 minutes, Pro about 5 (each clip takes 40 to 90 s). */
export const MINUTES_PER_BASIC = 2
export const MINUTES_PER_PRO = 5

/** Prices in USD (1 credit = $1) of the parts of a run. A part that is switched off is 0. */
export interface RunPrices {
  /** Finding topics, once per run. 0 when topics are placeholders. */
  exploreUsd: number
  /** One Basic short. 0 when shorts are free placeholders. */
  basicUsd: number
  /** One Pro short. */
  proUsd: number
  /** Pro can be chosen at all. When false every short is Basic. */
  proAvailable: boolean
}

export interface RunEstimate {
  /** Shorts asked for, and how many of those are Pro after limits. */
  n: number
  pro: number
  basic: number
  exploreUsd: number
  basicUsd: number
  proUsd: number
  /** Cost of the whole run. The balance must cover this before a run starts. */
  totalUsd: number
  minutes: number
  /** Cost of one more short, checked before each short starts. */
  perShortUsd: (isPro: boolean) => number
}

/**
 * What a run will cost and how long it takes, from its settings. The balance check before a run, the check before each
 * short and the run dialog all use this one function.
 */
export function estimateRun(s: Pick<ShortSettings, 'n' | 'pro'>, prices: RunPrices): RunEstimate {
  const n = Math.max(0, Math.trunc(s.n))
  const pro = prices.proAvailable ? Math.min(Math.max(0, Math.trunc(s.pro)), n) : 0
  const basic = n - pro
  const basicUsd = basic * prices.basicUsd
  const proUsd = pro * prices.proUsd
  return {
    n, pro, basic, exploreUsd: prices.exploreUsd, basicUsd, proUsd,
    totalUsd: prices.exploreUsd + basicUsd + proUsd,
    minutes: basic * MINUTES_PER_BASIC + pro * MINUTES_PER_PRO,
    perShortUsd: (isPro) => (isPro ? prices.proUsd : prices.basicUsd),
  }
}
