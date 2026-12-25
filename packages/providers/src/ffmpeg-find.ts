import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'

/**
 * Captions are drawn with ffmpeg's `ass` filter (libass). Many ffmpeg builds lack it (Homebrew's plain `ffmpeg`, some
 * minimal Docker images), and the render would then fail at its last step after the paid steps were done. So the
 * program is chosen once, by asking each candidate whether it has the filter, and the answer is used to refuse paid
 * video work up front instead.
 */
export interface FfmpegChoice {
  /** The ffmpeg to run, or null when none could be started. */
  ffmpeg: string | null
  /** The matching ffprobe. */
  ffprobe: string
  /** True when the chosen ffmpeg has the `ass` filter. */
  captions: boolean
  /** One sentence for logs and the UI when something is missing. */
  problem?: string
}

const EXE = process.platform === 'win32' ? '.exe' : ''
// Keg-only Homebrew builds are not on the PATH, so look there too.
const KNOWN_DIRS = [
  '/opt/homebrew/opt/ffmpeg-full/bin', '/usr/local/opt/ffmpeg-full/bin', '/home/linuxbrew/.linuxbrew/opt/ffmpeg-full/bin',
]

const ask = (bin: string, args: string[]): Promise<string | null> =>
  new Promise((res) => execFile(bin, ['-hide_banner', ...args], { encoding: 'utf8', timeout: 10_000 }, (e, out) => res(e ? null : out)))

export const hasAssFilter = (filterList: string) => /\bass\b\s+V->V/.test(filterList)

/** ffprobe lives next to ffmpeg; a bare name means "from the PATH". */
export const probeFor = (ffmpeg: string, env: Record<string, string | undefined> = process.env) =>
  env.FFPROBE_PATH || (isAbsolute(ffmpeg) ? join(dirname(ffmpeg), `ffprobe${EXE}`) : 'ffprobe')

export async function chooseFfmpeg(env: Record<string, string | undefined> = process.env, probe = ask): Promise<FfmpegChoice> {
  const candidates = [
    ...(env.FFMPEG_PATH ? [env.FFMPEG_PATH] : []), 'ffmpeg',
    ...KNOWN_DIRS.map((d) => join(d, `ffmpeg${EXE}`)).filter((p) => existsSync(p)),
  ]
  let firstWorking: string | undefined
  for (const bin of candidates) {
    if ((await probe(bin, ['-version'])) === null) continue
    firstWorking ??= bin
    if (hasAssFilter((await probe(bin, ['-filters'])) ?? '')) return { ffmpeg: bin, ffprobe: probeFor(bin, env), captions: true }
  }
  if (!firstWorking) return { ffmpeg: null, ffprobe: probeFor('ffmpeg', env), captions: false, problem: 'ffmpeg was not found. Install ffmpeg (with libass) or set FFMPEG_PATH and FFPROBE_PATH.' }
  return {
    ffmpeg: firstWorking, ffprobe: probeFor(firstWorking, env), captions: false,
    problem: 'This ffmpeg has no "ass" filter (built without libass), so captions cannot be drawn. Install one with libass (Mac: brew install ffmpeg-full; Debian/Ubuntu: apt install ffmpeg) or set FFMPEG_PATH and FFPROBE_PATH.',
  }
}

let chosen: Promise<FfmpegChoice> | undefined
let resolved: FfmpegChoice | undefined
/** Looks once per server start (it starts programs), then answers from memory. */
export const ffmpegChoice = (): Promise<FfmpegChoice> => (chosen ??= chooseFfmpeg().then((c) => { resolved = c; return c }))
/** The program to run: the chosen one once `ffmpegChoice()` has finished, otherwise what the environment says. */
export const ffmpegBin = () => resolved?.ffmpeg ?? process.env.FFMPEG_PATH ?? 'ffmpeg'
export const ffprobeBin = () => resolved?.ffmpeg ? resolved.ffprobe : process.env.FFPROBE_PATH ?? 'ffprobe'
/** True when ffmpeg runs and can draw captions. Video that needs captions is refused when this is false. */
export const captionsAvailable = async () => (await ffmpegChoice()).captions
/** True when ffmpeg runs at all (enough for placeholder video and voice trimming). */
export const ffmpegAvailable = async () => !!(await ffmpegChoice()).ffmpeg
