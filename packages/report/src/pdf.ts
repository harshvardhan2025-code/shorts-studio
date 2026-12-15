import PDFDocument from 'pdfkit'
import { existsSync } from 'node:fs'
import type { ChannelAnalysis } from '@shorts/core'

const C = { ink: '#1b2030', mute: '#6b7390', line: '#dfe3ee', acc: '#5b6cff', accSoft: '#eef0ff', ok: '#1f9d6b', warn: '#c98a0b', card: '#f6f7fb' }
const M = 48, W = 595.28 - M * 2

/** First installed font that covers Devanagari. The built-in PDF fonts only cover Latin. */
const UNICODE_FONTS: [string, string?][] = [
  ['C:/Windows/Fonts/Nirmala.ttc', 'NirmalaUI'],
  ['C:/Windows/Fonts/Nirmala.ttf'],
  ['/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf'],
  ['/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf'],
  ['/System/Library/Fonts/Supplemental/DevanagariMT.ttc', 'DevanagariMT'],
]
const unicodeFont = () => UNICODE_FONTS.find(([p]) => existsSync(p))

// Anything the built-in Helvetica (WinAnsi) can't draw.
const NON_LATIN = /[^\u0000-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/

const n = (v?: number) => (v === undefined ? 'n/a' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(v))
const pct = (v?: number) => (v === undefined ? 'n/a' : (v * 100).toFixed(1) + '%')

export function renderChannelReport(a: ChannelAnalysis, generatedAt = new Date()): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: M, info: { Title: `YouTube channel analysis: ${a.channel.title}`, Producer: 'AI Shorts Creator' } })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<Buffer>((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej) })

  const uf = unicodeFont()
  if (uf) doc.registerFont('Uni', uf[0], uf[1] as string)

  /** Pick a font able to draw `s`; if none can, replace the unsupported characters rather than print garbage. */
  const t = (s: string, bold = false): string => {
    if (!NON_LATIN.test(s)) { doc.font(bold ? 'Helvetica-Bold' : 'Helvetica'); return s }
    if (uf) { doc.font('Uni'); return s }
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica')
    return [...s].map((ch) => (NON_LATIN.test(ch) ? '?' : ch)).join('')
  }
  const text = (s: string, x: number, y: number, o: PDFKit.Mixins.TextOptions & { size?: number; color?: string; bold?: boolean } = {}) => {
    const { size = 10, color = C.ink, bold = false, ...rest } = o
    const out = t(s, bold)
    doc.fontSize(size).fillColor(color).text(out, x, y, rest)
  }
  const ensure = (h: number) => { if (doc.y + h > 842 - M) doc.addPage() }
  const h2 = (s: string) => { ensure(60); doc.moveDown(0.9); text(s, M, doc.y, { size: 13, bold: true }); doc.moveTo(M, doc.y + 3).lineTo(M + W, doc.y + 3).strokeColor(C.line).lineWidth(1).stroke(); doc.moveDown(0.6) }

  // ── Header band
  doc.rect(0, 0, 595.28, 112).fill(C.ink)
  text('YOUTUBE CHANNEL ANALYSIS', M, 30, { size: 9, color: '#9aa3c7', bold: true, characterSpacing: 1.2 })
  text(a.channel.title || 'Untitled channel', M, 46, { size: 24, color: '#ffffff', bold: true, width: W })
  text([a.channel.handle, a.channel.country, a.channel.createdAt ? 'since ' + a.channel.createdAt.slice(0, 4) : ''].filter(Boolean).join('  ·  '), M, 82, { size: 10, color: '#c3c9e6' })
  text(generatedAt.toISOString().slice(0, 10), M, 82, { size: 10, color: '#c3c9e6', width: W, align: 'right' })
  doc.y = 132

  // ── KPI grid
  const kpis: [string, string][] = [
    ['Subscribers', a.channel.subscribers === undefined ? 'hidden' : n(a.channel.subscribers)],
    ['Videos on channel', n(a.channel.videos)], ['Lifetime views', n(a.channel.views)], ['Videos analysed', String(a.sample)],
    ['Avg views / video', n(a.avgViews)], ['Median views', n(a.medianViews)], ['Engagement', pct(a.engagementRate)],
    ['Uploads / week (90 d)', a.uploadsPerWeek === undefined ? 'n/a' : a.uploadsPerWeek.toFixed(1)],
  ]
  const kw = (W - 3 * 10) / 4, top = doc.y
  kpis.forEach(([label, value], i) => {
    const x = M + (i % 4) * (kw + 10), y = top + Math.floor(i / 4) * 64
    doc.roundedRect(x, y, kw, 54, 8).fill(C.card)
    text(value, x + 12, y + 11, { size: 18, bold: true, width: kw - 24 })
    text(label, x + 12, y + 35, { size: 8.5, color: C.mute, width: kw - 24 })
  })
  doc.y = top + 2 * 64 + 4

  if (a.sample === 0) {
    ensure(120); doc.moveDown(0.5)
    const y = doc.y
    doc.roundedRect(M, y, W, 74, 8).fill(C.accSoft)
    text('No public videos to analyse yet', M + 16, y + 14, { size: 13, bold: true, color: C.acc })
    text('Once this channel has published videos, this report will show top performers, best posting times, title habits and keywords.', M + 16, y + 36, { size: 10, color: C.ink, width: W - 32 })
    doc.y = y + 90
  } else {
    // ── Format split
    h2('Format')
    const total = a.shorts + a.longForm || 1, y = doc.y + 2
    doc.roundedRect(M, y, W, 12, 6).fill(C.line)
    if (a.shorts) doc.roundedRect(M, y, Math.max(12, (W * a.shorts) / total), 12, 6).fill(C.acc)
    doc.y = y + 20
    text(`${a.shorts} Shorts (60 s or less)   ·   ${a.longForm} longer videos`, M, doc.y, { size: 10, color: C.mute })
    doc.moveDown(0.4)

    // ── Top videos
    h2('Top videos')
    text('VIEWS', M + W - 105, doc.y, { size: 7.5, color: C.mute, bold: true, width: 60, align: 'right' }); text('VS MEDIAN', M + W - 52, doc.y, { size: 7.5, color: C.mute, bold: true, width: 52, align: 'right' }); doc.moveDown(0.9)
    a.topVideos.forEach((v, i) => {
      ensure(24)
      const y2 = doc.y
      text(`${i + 1}`, M, y2, { size: 10, color: C.mute, width: 16 })
      text(v.title, M + 20, y2, { size: 10, width: W - 130, lineBreak: false, ellipsis: true })
      text(n(v.views), M + W - 105, y2, { size: 10, bold: true, width: 60, align: 'right' })
      text(v.vsMedian ? `${v.vsMedian}x` : '', M + W - 52, y2, { size: 10, color: C.mute, width: 52, align: 'right' })
      doc.y = y2 + 18
    })

    // ── Patterns need a decent sample
    h2('When your audience watches')
    if (!a.enoughForPatterns || !a.byWeekday) {
      text(`Not enough data yet. Posting-time and title patterns appear from 6 public videos (you have ${a.sample}).`, M, doc.y, { size: 10, color: C.mute, width: W })
    } else {
      const max = Math.max(...a.byWeekday.map((d) => d.avgViews), 1), bw = W / 7, base = doc.y + 86
      a.byWeekday.forEach((d, i) => {
        const h = (d.avgViews / max) * 70, x = M + i * bw + 8, best = d.day === a.bestWeekday
        doc.roundedRect(x, base - h, bw - 16, Math.max(h, 1.5), 3).fill(best ? C.acc : '#c9cff3')
        text(n(d.avgViews), M + i * bw, base - h - 12, { size: 8, color: C.mute, width: bw, align: 'center' })
        text(d.day.slice(0, 3), M + i * bw, base + 5, { size: 9, bold: best, width: bw, align: 'center' })
        text(`${d.count} vid`, M + i * bw, base + 17, { size: 7.5, color: C.mute, width: bw, align: 'center' })
      })
      doc.y = base + 34
      text(`Average views by weekday of upload (${a.tz}).` + (a.bestWeekday ? ` Best day so far: ${a.bestWeekday}` + (a.bestHour !== undefined ? `, around ${String(a.bestHour).padStart(2, '0')}:00.` : '.') : ''), M, doc.y, { size: 9.5, color: C.mute, width: W })
      doc.moveDown(0.2)

      h2('Title habits')
      const tt = a.titles!
      text(`Average length ${tt.avgLength} characters   ·   ${tt.pctWithNumber}% contain a number   ·   ${tt.pctQuestion}% are questions   ·   ${tt.pctWithEmojiOrHashtag}% use an emoji or hashtag`, M, doc.y, { size: 10, width: W })

      const chips = (label: string, items: { term: string; count: number }[]) => {
        if (!items.length) return
        ensure(40); doc.moveDown(0.8)
        text(label, M, doc.y, { size: 10, bold: true }); doc.moveDown(0.3)
        text(items.map((i) => `${i.term} (${i.count})`).join('   ·   '), M, doc.y, { size: 10, color: C.acc, width: W })
      }
      chips('Words your titles repeat', a.topKeywords)
      chips('Most-used tags', a.topTags)
    }
  }

  // ── Recommendations
  h2('What to do next')
  a.recommendations.forEach((r) => {
    ensure(36)
    const y = doc.y
    doc.circle(M + 4, y + 6, 2.5).fill(C.acc)
    text(r, M + 16, y, { size: 10.5, width: W - 16 })
    doc.moveDown(0.5)
  })

  // ── Footnote
  doc.moveDown(1.2); ensure(40)
  text(a.sample === 0 ? `Generated from the YouTube Data API on ${generatedAt.toISOString().slice(0, 10)}.` : `Based on the ${a.sample} most recent public video${a.sample === 1 ? '' : 's'} returned by the YouTube Data API on ${generatedAt.toISOString().slice(0, 10)}. Views are lifetime totals, so newer videos naturally show lower numbers. Small samples can mislead; treat patterns as hints.`,
    M, doc.y, { size: 8, color: C.mute, width: W })

  doc.end()
  return done
}
