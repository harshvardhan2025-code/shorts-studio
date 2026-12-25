import { describe, expect, it } from 'vitest'
import { chooseFfmpeg, hasAssFilter, probeFor } from './ffmpeg-find'

const WITH = ' ..  ass               V->V       Render ASS subtitles'
const WITHOUT = ' ..  aresample         A->A       Resample audio'
/** A fake machine: each program answers -version, and -filters with its own filter list (undefined = cannot start). */
const machine = (progs: Record<string, string | undefined>) => async (bin: string, args: string[]) => {
  const filters = progs[bin]
  if (filters === undefined) return null
  return args[0] === '-filters' ? filters : 'ffmpeg version 9'
}

describe('ffmpeg choice', () => {
  it('reads the ass filter from the list', () => {
    expect(hasAssFilter(WITH)).toBe(true)
    expect(hasAssFilter(WITHOUT)).toBe(false)
  })
  it('uses the PATH ffmpeg when it has captions', async () => {
    const c = await chooseFfmpeg({}, machine({ ffmpeg: WITH }))
    expect(c).toMatchObject({ ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', captions: true })
  })
  it('prefers FFMPEG_PATH and puts ffprobe beside it', async () => {
    const c = await chooseFfmpeg({ FFMPEG_PATH: '/opt/x/bin/ffmpeg' }, machine({ '/opt/x/bin/ffmpeg': WITH, ffmpeg: WITH }))
    expect(c.ffmpeg).toBe('/opt/x/bin/ffmpeg')
    expect(c.ffprobe).toBe('/opt/x/bin/ffprobe')
  })
  it('skips a build without libass for one that has it', async () => {
    const c = await chooseFfmpeg({ FFMPEG_PATH: '/bad/ffmpeg' }, machine({ '/bad/ffmpeg': WITHOUT, ffmpeg: WITH }))
    expect(c).toMatchObject({ ffmpeg: 'ffmpeg', captions: true })
  })
  it('reports a build without libass when it is the only one', async () => {
    const c = await chooseFfmpeg({}, machine({ ffmpeg: WITHOUT }))
    expect(c.captions).toBe(false)
    expect(c.ffmpeg).toBe('ffmpeg')
    expect(c.problem).toMatch(/libass/)
  })
  it('reports a missing ffmpeg', async () => {
    const c = await chooseFfmpeg({}, machine({}))
    expect(c).toMatchObject({ ffmpeg: null, captions: false })
    expect(c.problem).toMatch(/not found/)
  })
  it('keeps an explicit FFPROBE_PATH', () => {
    expect(probeFor('/a/ffmpeg', { FFPROBE_PATH: '/b/ffprobe' })).toBe('/b/ffprobe')
  })
})
