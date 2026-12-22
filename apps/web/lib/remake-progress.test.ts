import { describe, expect, it } from 'vitest'
import { clearRemakeStep, noteRemakeStep, remakeLabel, remakeStepOf } from './remake-progress'

describe('remake progress', () => {
  it('turns the pipeline log lines into the step a remake is on', () => {
    const lines: [string, string][] = [
      ['short-t1 script', 'writing the script'], ['short-t1 script ready', 'making the voice'], ['short-t1 voice', 'making the voice'],
      ['short-t1 visuals', 'making the pictures'], ['short-t1 render', 'putting the video together'], ['short-t1 check (attempt 1)', 'checking the video'],
    ]
    for (const [line, step] of lines) { noteRemakeStep('s1', line); expect(remakeStepOf('s1')).toBe(step) }
    expect(remakeLabel('s1')).toBe('Being remade: checking the video')
  })
  it('says plain "Being remade" when nothing is known, and forgets a finished remake', () => {
    expect(remakeLabel('never-seen')).toBe('Being remade')
    noteRemakeStep('s2', 'short-t1 render'); noteRemakeStep('s2', 'something else')
    expect(remakeStepOf('s2')).toBe('putting the video together')
    clearRemakeStep('s2')
    expect(remakeStepOf('s2')).toBeNull()
  })
})
