/**
 * Captions are drawn with ffmpeg's `ass` filter (libass). Homebrew's plain `ffmpeg` has none, so tests pick the ffmpeg
 * the app itself would use (`ffmpegChoice`: FFMPEG_PATH, the PATH, then keg-only `ffmpeg-full`) and export it for the
 * tests that call `ffmpeg` and `ffprobe` directly.
 */
import { ffmpegChoice } from '@shorts/providers'

const c = await ffmpegChoice()
if (c.ffmpeg && c.captions) {
  process.env.FFMPEG_PATH ||= c.ffmpeg
  process.env.FFPROBE_PATH ||= c.ffprobe
}
