'use client'
import Link from 'next/link'

export interface RecentShort { id: string; title: string; videoFile: string; href: string; where: string; durationS: number | null
  /** Already formatted on the server, so the client renders the same text. */
  date: string }

/** The newest finished shorts, playable right here. Starting one pauses any other that is playing. */
export function RecentShorts({ shorts }: { shorts: RecentShort[] }) {
  function only(e: React.SyntheticEvent<HTMLVideoElement>) {
    document.querySelectorAll<HTMLVideoElement>('.recent video').forEach((v) => { if (v !== e.currentTarget) v.pause() })
  }
  return (
    <div className="recent">
      {shorts.map((s) => (
        <div key={s.id} className="recent-item">
          <video src={`/api/videos/${s.videoFile}#t=0.5`} controls playsInline preload="metadata" onPlay={only} />
          <Link href={s.href} className="recent-title" title={s.title}>{s.title}</Link>
          <div className="tiny mute">{s.where}{s.durationS ? ` · ${Math.round(s.durationS)} sec` : ''} · {s.date}</div>
        </div>))}
    </div>)
}
