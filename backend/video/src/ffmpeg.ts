import { spawn } from 'node:child_process'
import { ffmpegBin } from '@shorts/providers'

const ffprobeBin = () => process.env.FFPROBE_PATH || 'ffprobe'

function exec(bin: string, args: string[], cwd?: string): Promise<string> {
  return new Promise((res, rej) => {
    const p = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('error', () => rej(new Error(`${bin} not found. Install ffmpeg or set FFMPEG_PATH / FFPROBE_PATH.`)))
    // No exit code means the system killed it, which on a small server almost always means out of memory.
    p.on('close', (c, sig) => (c === 0 ? res(out) : rej(new Error(`${bin} ${c === null ? `was killed (${sig ?? 'no signal'}), probably out of memory` : `failed (code ${c})`}: ${err.slice(-400)}`.trim()))))
  })
}

/** Runs ffmpeg in `cwd` (relative file names keep Windows paths out of filter strings). */
export const ffmpeg = (args: string[], cwd: string) => exec(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], cwd)

export async function durationOf(file: string, cwd: string): Promise<number> {
  const out = await exec(ffprobeBin(), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], cwd)
  const d = Number(out.trim())
  if (!Number.isFinite(d)) throw new Error(`could not read the length of ${file}`)
  return d
}

/** Integrated loudness in LUFS, or undefined when it cannot be measured (for example a silent track). */
export function loudnessOf(file: string, cwd: string): Promise<number | undefined> {
  return new Promise((res) => {
    const p = spawn(ffmpegBin(), ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { cwd, stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    p.stderr.on('data', (d) => { err += d })
    p.on('error', () => res(undefined))
    p.on('close', () => {
      const found = [...err.matchAll(/\bI:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1]
      const lufs = Number(found)
      // -70 is what the meter reports for silence.
      res(found !== undefined && lufs > -69 ? lufs : undefined)
    })
  })
}
