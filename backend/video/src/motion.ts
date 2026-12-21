import type { Shot } from '@shorts/core'

const round = (n: number) => +n.toFixed(4)

/** Smoothstep of the progress through the scene: slow start, slow stop, instead of a constant-speed drift. */
const ease = (n: number) => `((on/${n})*(on/${n})*(3-2*on/${n}))`

/** What a scene does when the script gives no shot plan: push in and pull out on alternate scenes, aimed at the middle. */
export const defaultShot = (i: number): Shot => ({ framing: 'medium', camera: i % 2 === 0 ? 'push_in' : 'pull_out', focus: { x: 0.5, y: 0.5 } })

/**
 * The zoompan filter for one picture. `n` is the number of frames. The picture is already upscaled, so the zoom stays
 * sharp. The camera aims at the planned focus point: a push-in drifts toward it, a pull-out starts on it, and the
 * pans slide across at a slight zoom. Every move is eased and kept inside the picture.
 */
export function zoompanFor(shot: Shot | undefined, i: number, n: number, size: { width: number; height: number; fps: number }): string {
  const s = shot ?? defaultShot(i)
  const e = ease(Math.max(1, n))
  const fx = round(s.focus.x), fy = round(s.focus.y)
  // Where the centre of the view is, as a fraction of the picture, and how far in the camera is.
  let z: string, cx: string, cy: string
  switch (s.camera) {
    case 'pull_out': z = `1.12-0.12*${e}`; cx = `(${fx}+(0.5-${fx})*${e})`; cy = `(${fy}+(0.5-${fy})*${e})`; break
    case 'pan_left': z = '1.1'; cx = `(0.56-0.12*${e})`; cy = `(0.5+(${fy}-0.5)*0.5)`; break
    case 'pan_right': z = '1.1'; cx = `(0.44+0.12*${e})`; cy = `(0.5+(${fy}-0.5)*0.5)`; break
    default: z = `1+0.12*${e}`; cx = `(0.5+(${fx}-0.5)*${e})`; cy = `(0.5+(${fy}-0.5)*${e})`
  }
  const x = `max(0,min(iw-iw/zoom,iw*${cx}-iw/zoom/2))`
  const y = `max(0,min(ih-ih/zoom,ih*${cy}-ih/zoom/2))`
  return `zoompan=z='${z}':x='${x}':y='${y}':d=${n}:s=${size.width}x${size.height}:fps=${size.fps}`
}
