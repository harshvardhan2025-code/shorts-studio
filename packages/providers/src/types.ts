import type { ZodType, ZodTypeDef } from 'zod'
import type { ResearchReport, Script, TopicKind, Shot, UsageItem, VoiceSpec } from '@shorts/core'

export interface WordTiming { word: string; startS: number; endS: number }
export interface RawTopic {
  title: string; angle: string; hook: string; sources: string[]
  momentum: number; fit: number; saturation: number; freshness: number
  /** Set when the provider has already ranked the topics; replaces the score formula. */
  score?: number
  /** Format of the short (news, explainer, story...), when the provider knows it. */
  kind?: TopicKind
}
export interface StockClip { id: string; url: string }

/** Paid providers list what they used (model, units, price). Credits are charged from these. */
export interface Usage { usage?: UsageItem[] }

export type LLMTask = 'fill' | 'enrich' | 'script' | 'policy' | 'clarity' | 'summary' | 'match'
export interface LLM {
  json<T>(o: { task: LLMTask; system: string; prompt: string; schema: ZodType<T, ZodTypeDef, unknown>; model: 'fast' | 'smart'; attempt?: number }): Promise<{ data: T; usd: number } & Usage>
}
export interface TTS {
  /** `durationS` is the clip's real length when known; words are timed inside the clip. */
  /** `voice`: how the speaking character should sound; left out, the narrator's voice. */
  speak(text: string, voiceId: string, lang: 'en' | 'hi', voice?: VoiceSpec): Promise<{ audio: Uint8Array; words: WordTiming[]; usd: number; durationS?: number } & Usage>
}
export interface StockVideo { search(q: string, o: { orientation: 'portrait'; minSec: number }): Promise<StockClip[]> }
/** One short video clip per scene (Basic with video). The clip is silent: the voice is ours. */
export interface SceneClipGen { generate(prompt: string, o: { seconds: number; width: number; height: number; /** The script's picture look (script.style). */ style?: string }): Promise<{ file: Uint8Array; usd: number } & Usage> }
export interface VideoGen { generate(prompt: string, o: { model: string; seconds: number; aspect: '9:16' }): Promise<{ file: Uint8Array; usd: number } & Usage> }
/** One still image per scene (Basic video). */
export interface ImageGen { generate(prompt: string, o: { seed: number; width: number; height: number; /** The script's picture look (script.style). */ style?: string }): Promise<{ file: Uint8Array; usd: number } & Usage> }
/** Trend discovery: YouTube search/stats + trend data + web search behind one call. */
export interface Research { discover(keywords: string[], niche: string, count?: number): Promise<{ topics: RawTopic[]; usd: number; report?: ResearchReport } & Usage> }

/** One scene of a Basic short: its voice clip (timings inside the clip) and its picture. */
export interface SceneMedia {
  audio: Uint8Array; durationS: number; words: WordTiming[]
  /** The scene's picture (zoomed by the renderer), or ... */
  image?: Uint8Array
  /** ... a generated video clip (used as is, fitted to the voice length). One of the two is set. */
  video?: Uint8Array
  /** Camera move for this picture (from the script's shot plan). */
  shot?: Shot
  /** The story's big moment: the renderer adds a hit sound at its start. */
  impact?: boolean
}
export interface Renderer {
  render(i: { script: Script; voice: Uint8Array; words: WordTiming[]; clips: Uint8Array[]; scenes?: SceneMedia[] }): Promise<{ file: Uint8Array; thumb: Uint8Array; durationS: number; firstWordAtS: number; usd: number; width?: number; height?: number; loudnessLufs?: number } & Usage>
}
export interface Storage { put(key: string, body: Uint8Array): Promise<void> }

export interface Providers {
  llm: LLM; tts: TTS; stock: StockVideo; videoGen: VideoGen; research: Research; renderer: Renderer; storage: Storage
  /** Set when shorts use one generated image per scene (Basic). */
  images?: ImageGen
  /** Set when shorts use one generated video clip per scene; takes the place of `images`. */
  sceneClips?: SceneClipGen
}
