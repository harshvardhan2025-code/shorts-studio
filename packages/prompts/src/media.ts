/** Pictures, video clips and voices. Their wording is added to words the script already wrote (scene, characters). */

/** The framing words in each picture prompt, from the script's `shot.framing`. */
export const FRAMING: Record<string, string> = {
  wide: 'wide establishing shot, the whole scene visible',
  medium: 'medium shot, characters seen from the waist up or at full body',
  close: 'close-up shot, the face fills the frame',
}

/**
 * The look of a picture or clip is chosen by the script writer for each topic (`script.style`: a clean realistic photo for a
 * phone, a storybook illustration for a children's story). These are the parts code always adds, and the fallback look for
 * older scripts that have no style. Set `IMAGE_STYLE` or `VIDEO_STYLE` in the environment to force one look for every short.
 */
export const IMAGE_FIXED = 'vertical 9:16 composition, no text'
export const VIDEO_FIXED = 'smooth natural motion, vertical 9:16, no text, no subtitles'
const tidy = (s: string) => s.trim().replace(/[.,;\s]+$/, '').slice(0, 200)
/** The writer's style plus the fixed parts, or undefined when the script has no style. */
export const imageLook = (style?: string): string | undefined => (style?.trim() ? `${tidy(style)}, ${IMAGE_FIXED}` : undefined)
export const videoLook = (style?: string): string | undefined => (style?.trim() ? `${tidy(style)}, ${VIDEO_FIXED}` : undefined)

/** Fallback look for a Basic picture when the script gives no style. */
export const IMAGE_STYLE = 'warm storybook illustration, soft cinematic light, rich colours, vertical 9:16 composition, no text'

/** Fallback look for a Pro clip when the script gives no style. */
export const VIDEO_STYLE = 'cinematic, smooth natural motion, soft light, rich colours, vertical 9:16, no text, no subtitles'

/** The final picture request: the scene prompt (framing, characters' looks, scene), then the look. */
export const imageRequest = (scene: string, style: string): string => `${scene}, ${style}`

/** The final clip request. */
export const clipRequest = (scene: string, style: string): string => `${scene}. ${style}`

/**
 * ElevenLabs has no child presets and no old women, so a character that old (or young) gets a delivery cue before the
 * line when the chosen preset is not already that age. Whisper does not read the cue back (tested 22 Dec 2026).
 */
export const VOICE_CUES: Partial<Record<'child' | 'young' | 'adult' | 'elder', string>> = {
  child: '[speaking in the high, small voice of a young child] ',
  elder: '[speaking slowly in the voice of a very old person] ',
}

/** The sentence a user reads when recording their voice: about 25 words (10 to 14 s), neutral in gender. */
export const VOICE_SAMPLE_SENTENCES: Record<'en' | 'hi', string> = {
  en: 'The sun rose over the quiet hills, and a small bird began to sing. I love telling stories, because every story starts with one simple idea.',
  hi: 'सुबह की पहली किरण के साथ एक नई कहानी शुरू होती है। हर कहानी एक छोटे से विचार से जन्म लेती है, और आज की कहानी आपको ज़रूर पसंद आएगी।',
}
