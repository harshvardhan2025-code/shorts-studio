/**
 * Whether a public video says it is AI-made. YouTube's own "synthetic media" flag is only returned to the video's
 * owner (checked on 50 viral Shorts: missing on all), so this reads what the creator wrote. It is a guess: a channel that
 * does not say so is missed, and a video that only mentions AI can be counted. Use it to prefer, never to filter out.
 */
const SAYS_AI = [
  /\bAI\b/,                                                   // "AI", "A.K.P. AI CARTOON", not "hai" or "said"
  /#ai\w*/i,                                                  // #ai, #aicartoon, #aivideo
  /\bai[ -]?(generated|video|cartoon|animation|animated|story|art|voice)\b/i,
  /\b(chatgpt|midjourney|sora|veo ?\d?|kling|runway|seedance|pika)\b/i,
]

export const isAiMade = (...parts: (string | undefined)[]): boolean => {
  const text = parts.filter(Boolean).join(' ')
  return SAYS_AI.some((r) => r.test(text))
}

/** Search term added in no-niche mode so videos made the same way (AI voice and pictures) are always in the pool. */
export const AI_TERM = { hi: 'AI cartoon story Hindi', en: 'AI cartoon story' } as const
