import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fromRoot } from '@shorts/core/paths'
import type { Renderer, Storage } from './types'

/**
 * Sample-mode rendering: a REAL, playable 1080x1920 mp4 made with ffmpeg (gradient background, the hook, then each
 * beat's on-screen text, silent audio track). It is clearly a placeholder, not an AI video — but it lets us test
 * the whole path (render -> store -> preview -> upload) before any paid provider is connected.
 */
const FONTS = [
  process.env.SAMPLE_FONT, 'C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/System/Library/Fonts/Helvetica.ttc',
].filter((f): f is string => !!f)

export const ffmpegBin = () => process.env.FFMPEG_PATH || 'ffmpeg'

function run(args: string[]): Promise<void> {
  return new Promise((res, rej) => {
    const p = spawn(ffmpegBin(), ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    p.stderr.on('data', (d) => { err += d })
    p.on('error', () => rej(new Error('ffmpeg not found. Install it or set FFMPEG_PATH.')))
    p.on('close', (c, sig) => (c === 0 ? res() : rej(new Error(`ffmpeg ${c === null ? `was killed (${sig ?? 'no signal'}), probably out of memory` : `failed (code ${c})`}: ${err.slice(-300)}`.trim()))))
  })
}

// Asked on every page view, so the check (it starts the program) runs once per server start.
let ffmpegFound: Promise<boolean> | undefined
export const ffmpegAvailable = (): Promise<boolean> => (ffmpegFound ??= run(['-version']).then(() => true, () => false))

const wrap = (s: string, w = 20) => {
  const lines: string[] = []; let cur = ''
  for (const word of s.split(/\s+/).filter(Boolean)) {
    if ((cur + ' ' + word).trim().length > w) { lines.push(cur); cur = word } else cur = (cur + ' ' + word).trim()
  }
  if (cur) lines.push(cur)
  return lines.join('\n')
}
const ffPath = (p: string) => p.replace(/\\/g, '/').replace(/:/g, '\\:')

export const sampleRenderer: Renderer = {
  async render({ script, words }) {
    const font = FONTS.find((f) => existsSync(f))
    if (!font) throw new Error('No font found for sample video. Set SAMPLE_FONT to a .ttf path.')
    const durationS = Math.max(6, Math.min(60, words[words.length - 1]?.endS ?? 12))
    const dir = await mkdtemp(join(tmpdir(), 'shorts-'))
    try {
      const segs = [script.hook, ...script.beats.map((b) => b.onScreen)]
      const per = durationS / segs.length
      const draws: string[] = []
      for (let i = 0; i < segs.length; i++) {
        const f = join(dir, `t${i}.txt`)
        await writeFile(f, wrap(segs[i]!), 'utf8')
        const big = i === 0
        draws.push(
          `drawtext=fontfile='${ffPath(font)}':textfile='${ffPath(f)}':fontcolor=white:fontsize=${big ? 84 : 72}:line_spacing=18:` +
          `x=(w-text_w)/2:y=(h-text_h)/2:box=1:boxcolor=black@0.35:boxborderw=28:enable='between(t,${(i * per).toFixed(2)},${((i + 1) * per).toFixed(2)})'`,
        )
      }
      const tag = join(dir, 'tag.txt'); await writeFile(tag, 'SAMPLE VIDEO - placeholder', 'utf8')
      draws.push(`drawtext=fontfile='${ffPath(font)}':textfile='${ffPath(tag)}':fontcolor=white@0.7:fontsize=40:x=(w-text_w)/2:y=h-160`)
      const out = join(dir, 'out.mp4'), thumb = join(dir, 'thumb.jpg')
      await run([
        '-f', 'lavfi', '-i', `gradients=s=1080x1920:d=${durationS}:c0=0x2a1f6b:c1=0x7a2f6e:speed=0.02:rate=30`,
        '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
        '-t', String(durationS), '-vf', draws.join(','),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '26', '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart', out,
      ])
      await run(['-ss', '1', '-i', out, '-frames:v', '1', '-q:v', '4', thumb])
      return { file: new Uint8Array(await readFile(out)), thumb: new Uint8Array(await readFile(thumb)), durationS: +durationS.toFixed(2), firstWordAtS: words[0]?.startS ?? 0, usd: 0, width: 1080, height: 1920 }
    } finally { await rm(dir, { recursive: true, force: true }) }
  },
}

/** Local-disk storage under data/videos (served by /api/videos/[key]). */
export const videoDir = () => fromRoot(process.env.VIDEO_DIR ?? join('data', 'videos'))
export const diskStorage: Storage = {
  async put(key, body) {
    const f = join(videoDir(), key)
    await mkdir(dirname(f), { recursive: true })
    await writeFile(f, body)
  },
}
