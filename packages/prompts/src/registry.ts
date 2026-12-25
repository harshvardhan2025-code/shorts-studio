/**
 * The list the README is made from: every prompt, where it is used and when. Add a prompt to its file, then add a line
 * here; the test fails when this list and README.md differ, and `pnpm --filter @shorts/prompts docs` rewrites the README.
 */
import { DATA_NOTICE, DISCOVERY, NICHE_BRIEFS, RESEARCH, jsonReply } from './discovery'
import { FORMAT_SCRIPT_RULES, KIND_MEANING } from './formats'
import { FRAMING, IMAGE_STYLE, VIDEO_STYLE, VOICE_CUES, VOICE_SAMPLE_SENTENCES, clipRequest, imageLook, imageRequest, videoLook } from './media'
import { CLARITY_CHECK, ENRICH_SYSTEM, FILL_SYSTEM, POLICY_SYSTEM, claritySystem, clarityPrompt, matchPrompt, policyPrompt, summaryPrompt } from './review'
import { CLARITY_RULES, SCRIPT_RULES, clarityRewrite, policyRewrite, lengthOverride, proLengthOverride, scriptRequest, scriptSystem, topicBrief, ideaFacts } from './script'

export interface PromptEntry {
  id: string
  group: 'Discovery' | 'Script' | 'Checks and profile' | 'Pictures, clips and voice'
  /** Where it is sent from (file) */
  usedIn: string
  /** When, in plain words */
  when: string
  /** The text, or a sample of what a builder produces */
  text: string
}

const sample = { language: 'en' as const, tone: 'friendly', audience: 'phone buyers in India' }

export const REGISTRY: PromptEntry[] = [
  { id: 'discovery.terms', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'A niche was chosen: asks for 3 YouTube search terms.', text: DISCOVERY.terms },
  { id: 'discovery.termsOpen', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'No niche: asks for search terms the most-viewed list does not cover.', text: DISCOVERY.termsOpen },
  { id: 'discovery.names', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'Finds character, person or series names that repeat in the videos found.', text: DISCOVERY.names },
  { id: 'discovery.group', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'A niche was chosen: turns the videos found into topics (title, angle, hook, format, fit).', text: DISCOVERY.group },
  { id: 'discovery.groupOpen', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'No niche: turns the most-viewed Shorts in India into new ideas.', text: DISCOVERY.groupOpen },
  { id: 'research.system', group: 'Discovery', usedIn: 'backend/explore/src/research.ts', when: 'Nothing trending matched the user\'s idea (no Shorts found, or none about the idea): starts the research agent (LangGraph), followed by the profile as data. Sample for a run where YouTube found nothing.', text: RESEARCH.system({ today: '<today>', maxRounds: 4, reason: 'none' }) },
  { id: 'research.toolNews', group: 'Discovery', usedIn: 'backend/explore/src/research.ts', when: 'Description of the google_news tool the research agent can call.', text: RESEARCH.tools.news },
  { id: 'research.toolWeb', group: 'Discovery', usedIn: 'backend/explore/src/research.ts', when: 'Description of the web_search tool (LangSearch) the research agent can call.', text: RESEARCH.tools.web },
  { id: 'research.final', group: 'Discovery', usedIn: 'backend/explore/src/research.ts', when: 'Sent to the research agent when it has used its rounds of searching, so it answers with what it found.', text: RESEARCH.final },
  { id: 'discovery.pattern', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'Gemini only: watches example videos and describes how they are built. Skipped with Pollinations models.', text: DISCOVERY.pattern },
  { id: 'discovery.dataNotice', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'Between every prompt above and its data, so text inside video titles is not taken as an instruction.', text: DATA_NOTICE.trim() },
  { id: 'discovery.jsonReply', group: 'Discovery', usedIn: 'backend/explore/src/pollinations.ts', when: 'Added after every prompt sent to a Pollinations model. Sample with a tiny schema.', text: jsonReply({ type: 'object' }).trim() },
  { id: 'discovery.nicheBriefs', group: 'Discovery', usedIn: 'apps/web/lib/explore.ts', when: 'A niche chosen on Home is sent in full instead of the bare word.', text: Object.values(NICHE_BRIEFS).join('\n') },
  { id: 'formats.meaning', group: 'Discovery', usedIn: 'backend/explore/src/brain.ts', when: 'Sent with allowedFormats so the model knows what each format is.', text: Object.entries(KIND_MEANING).map(([k, v]) => `${k}: ${v}`).join('\n') },

  { id: 'script.system', group: 'Script', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'First line of every script request. Sample for English, friendly, phone buyers.', text: scriptSystem(sample) },
  { id: 'script.rules', group: 'Script', usedIn: 'backend/explore/src/providers.ts', when: 'Sent with every script request: length, hook, characters, delivery, speakers, shots, clarity.', text: SCRIPT_RULES },
  { id: 'script.clarityRules', group: 'Script', usedIn: 'backend/explore/src/providers.ts', when: 'The last part of script.rules. Written for the ear, not the page.', text: CLARITY_RULES },
  { id: 'script.formatRules', group: 'Script', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'Added to the topic brief for the topic\'s format.', text: Object.entries(FORMAT_SCRIPT_RULES).map(([k, v]) => `${k}: ${v}`).join('\n\n') },
  { id: 'script.request', group: 'Script', usedIn: 'backend/explore/src/providers.ts', when: 'How the script request is put together. Sample with placeholders.', text: scriptRequest({ system: '<script.system>', pattern: '<pattern from discovery, if any>', topic: '<topic brief>' }).replace(SCRIPT_RULES, '<script.rules>') },
  { id: 'script.topicBrief', group: 'Script', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'The topic brief. The last three lines are added only when they apply (a chosen length or Pro, notes on a remake, My voice).', text: topicBrief({ title: '<title>', angle: '<angle>', hook: '<hook idea>', formatRule: '<format rule>', lengthOverride: ' <length override>', notes: '<what the user asked to change>', ownVoiceWhere: '<where the creator reads>' }) },
  { id: 'script.ideaFacts', group: 'Script', usedIn: 'backend/explore/src/providers.ts', when: 'Added to the script request for a topic researched from the user\'s idea on the web: its checked facts are the only facts the script may use. Sample with one fact.', text: ideaFacts([{ text: '<fact>', sources: [{ site: '<site>', date: '<date>' }] }]) },
  { id: 'script.lengthOverride', group: 'Script', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'A length chosen by the user. Sample for 30 s.', text: lengthOverride({ seconds: 30, beats: 8, wordsMin: 60, wordsMax: 69 }) },
  { id: 'script.proLengthOverride', group: 'Script', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'A Pro short with no chosen length. Sample for 20 s.', text: proLengthOverride(20) },
  { id: 'script.clarityRewrite', group: 'Script', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'A second reader found the draft hard to follow: asks for it again, once.', text: clarityRewrite({ problems: ['<problem 1>', '<problem 2>'], draft: '<first draft, spoken lines>' }) },

  { id: 'script.policyRewrite', group: 'Script', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'The safety check rejected the script: asks for it again, once, before any voice, picture or clip is paid for.', text: policyRewrite({ reason: '<reason from the safety check>', draft: '<first draft, spoken lines>' }) },
  { id: 'checks.clarity', group: 'Checks and profile', usedIn: 'backend/explore/src/providers.ts', when: 'Reads the finished script and says whether it is easy to follow when heard once.', text: clarityPrompt({ system: claritySystem(sample), script: '<spoken lines>' }) },
  { id: 'checks.summary', group: 'Checks and profile', usedIn: 'backend/explore/src/providers.ts', when: 'Comprehension test, step 1: a viewer who sees only the finished script says in one sentence what it is about, and whether the hook was answered.', text: summaryPrompt({ system: claritySystem(sample), script: '<spoken lines>' }) },
  { id: 'checks.match', group: 'Checks and profile', usedIn: 'backend/explore/src/providers.ts', when: 'Comprehension test, step 2: compares that summary with what the topic was meant to say. A mismatch or an unanswered hook goes to the one rewrite.', text: matchPrompt({ intended: '<topic title and angle>', summary: '<the viewer\'s summary>' }) },
  { id: 'checks.policy', group: 'Checks and profile', usedIn: 'backend/explore/src/providers.ts', when: 'Safety check after the video is made. The channel\'s banned topics are added when it has any.', text: policyPrompt({ system: POLICY_SYSTEM, banned: '<banned topics>', script: '<script JSON>' }) },
  { id: 'profile.enrich', group: 'Checks and profile', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'Start of a run, with placeholder providers only. Explore answers this itself without a model.', text: ENRICH_SYSTEM },
  { id: 'profile.fill', group: 'Checks and profile', usedIn: 'packages/pipeline/src/profile.ts', when: 'Fills niche, audience and tone from a linked YouTube channel.', text: FILL_SYSTEM },

  { id: 'media.framing', group: 'Pictures, clips and voice', usedIn: 'packages/pipeline/src/pipeline.ts', when: 'The first words of each picture prompt, from the beat\'s shot.', text: Object.entries(FRAMING).map(([k, v]) => `${k}: ${v}`).join('\n') },
  { id: 'media.imageStyle', group: 'Pictures, clips and voice', usedIn: 'backend/video/src/config.ts', when: 'The look of a Basic picture comes from the script writer (script.style, chosen per topic). This is the fallback for older scripts; IMAGE_STYLE in the environment forces it for every short.', text: IMAGE_STYLE },
  { id: 'media.videoStyle', group: 'Pictures, clips and voice', usedIn: 'backend/video/src/config.ts', when: 'The look of a Pro clip comes from the script writer (script.style). This is the fallback for older scripts; VIDEO_STYLE in the environment forces it for every short.', text: VIDEO_STYLE },
  { id: 'media.requests', group: 'Pictures, clips and voice', usedIn: 'backend/video/src/basic.ts', when: 'How the scene prompt and the look are joined. Sample.', text: `picture: ${imageRequest('<scene prompt>', imageLook('<script.style>')!)}\nclip: ${clipRequest('<scene prompt>', videoLook('<script.style>')!)}` },
  { id: 'media.voiceCues', group: 'Pictures, clips and voice', usedIn: 'backend/video/src/voices.ts', when: 'Put before a line when no ElevenLabs preset is that young or that old.', text: Object.entries(VOICE_CUES).map(([k, v]) => `${k}: ${v}`).join('\n') },
  { id: 'media.voiceSample', group: 'Pictures, clips and voice', usedIn: 'backend/video/src/voice-sample.ts', when: 'The sentence a user reads when recording their own voice (not sent to a model).', text: Object.entries(VOICE_SAMPLE_SENTENCES).map(([k, v]) => `${k}: ${v}`).join('\n') },
]
