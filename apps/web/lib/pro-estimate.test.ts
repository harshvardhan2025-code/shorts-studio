import { describe, expect, it } from 'vitest'
import { proEstimateUsd } from './video'

describe('Pro estimate', () => {
  it('follows the clip cap and the model price', () => {
    expect(proEstimateUsd({})).toBe(0.47) // 4 scenes x 5 s x $0.021 + $0.05
    expect(proEstimateUsd({ VIDEO_MAX_S: '2' })).toBe(0.22) // 4 x 2 s x $0.021 + $0.05
    expect(proEstimateUsd({ VIDEO_MODEL: 'bytedance/seedance-2.0-fast', VIDEO_MAX_S: '5', VIDEO_MIN_S: '4' })).toBe(1.45)
  })
  it('can be set by hand', () => {
    expect(proEstimateUsd({ PRO_ESTIMATE_USD: '1.5' })).toBe(1.5)
  })
  it('assumes the dearest price for a model we have no price for', () => {
    expect(proEstimateUsd({ VIDEO_MODEL: 'x/unknown' })).toBe(+(0.05 + 4 * 5 * 0.07).toFixed(2))
  })
})
