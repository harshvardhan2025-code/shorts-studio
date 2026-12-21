import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'vitest'
import { basicConfig } from './config'
import { basicRenderer, basicVoice } from './basic'
import { makePollinations } from './pollinations'

const env = readFileSync('../../apps/web/.env.local', 'utf8')
const key = /^POLLINATIONS_API_KEY=(.+)$/m.exec(env)![1]!.trim()
it('replay of the failing script', async () => {
  const cfg = basicConfig({})
  const pol = makePollinations({ apiKey: key })
  const dir = mkdtempSync(join(tmpdir(), 'real-'))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=green:s=576x1024', '-frames:v', '1', join(dir, 'i.jpg')])
  const jpg = new Uint8Array(readFileSync(join(dir, 'i.jpg')))
  const texts = [
    'जंगल का रास्ता कठिन हुआ—शेरनी की बेटियों ने माँ का साथ कैसे दिया? चाँदनी वन में दृष्टिहीन शेरनी तारा अपनी दो बेटियों, मीरा और चिकी, के साथ रहती थी।',
    'एक सुबह उन्हें सुगंधित जामुनों वाली खुली घासभूमि तक नया रास्ता खोजना था।',
    'रास्ता ऊबड़-खाबड़ था; बेटियाँ बोलीं, “माँ, आगे छोटी जड़ है—अब दायाँ कदम!”',
    'तारा ने हवा की खुशबू सूँघी, पक्षियों की पुकार सुनी, और आत्मविश्वास से दिशा चुनी।',
    'जब बेटियाँ उलझीं, माँ ने पंजों से धरती टटोलकर उन्हें समतल राह बताई।',
    'तीनों ने मिलकर जामुन पाए; मीरा हँसी, “आज हम सबने मिलकर रास्ता देखा!”',
  ]
  const tts = basicVoice(pol, cfg)
  const scenes = []
  for (const t of texts) {
    const v = await tts.speak(t, 'default', 'hi')
    const f = join(dir, `a${scenes.length}.wav`); writeFileSync(f, v.audio)
    const real = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString())
    console.log('SCENE', scenes.length + 1, 'durationS', v.durationS, 'wavProbe', real.toFixed(3), 'bytes', v.audio.length, 'expected', ((v.audio.length - 44) / 88200).toFixed(3))
    scenes.push({ audio: v.audio, durationS: v.durationS!, words: v.words, image: jpg })
  }
  const script = { hook: 'h', beats: [], cta: 'c', title: 't', description: '', caption: '', hashtags: [], language: 'hi' as const }
  const out = await basicRenderer(cfg).render({ script, voice: new Uint8Array(), words: [], clips: [], scenes })
  const f = join(dir, 'out.mp4'); writeFileSync(f, out.file)
  console.log('SUM', scenes.reduce((a, s) => a + s.durationS, 0), execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', f]).toString().replace(/\n/g, ' '))
}, 400000)
