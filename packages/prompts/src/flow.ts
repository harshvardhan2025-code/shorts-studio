/**
 * The flow file (docs/prompt-flow.md): every step of discovery and generation in order, with its prompts (text taken from
 * the registry, so it cannot go stale), what goes in and what comes out. The input and output examples are written by hand
 * here and use realistic data; when a prompt's input or output shape changes, change its example too.
 */
export interface FlowStep {
  /** Heading */
  title: string
  /** What happens, in plain words */
  what: string
  /** Registry ids of the prompts sent in this step, in the order they are used. Empty when no model is asked. */
  prompts: string[]
  input: string
  output: string
  /** Extra notes: when the step is skipped, how its answer is used */
  note?: string
}
export interface FlowPart { title: string; intro: string; steps: FlowStep[] }

const json = (x: unknown) => JSON.stringify(x, null, 2)

const profile = { niche: 'Tech (new phones and gadgets, AI tools, apps...)', audience: 'everyone', tone: 'friendly', language: 'en', keywords: [], bannedTopics: [], open: false }
const videos = [
  { id: 'V1', title: 'iPhone vs Android battery test', channel: 'GadgetGuru', views: 182000, subs: 24000, ageDays: 2, seconds: 38 },
  { id: 'V2', title: 'AI tool writes your homework in 10 seconds', channel: 'TechBytes', views: 96000, subs: 51000, ageDays: 1, seconds: 31, ai: true },
]

export const FLOW: FlowPart[] = [
  {
    title: 'Part 1. Discovery: what to make',
    intro: 'Explore looks at what is working on YouTube now and turns it into new topics. Code does the searching, counting and ranking. The model only suggests search terms, names, and groups videos into original topics.',
    steps: [
      {
        title: '1. Get YouTube Shorts',
        what: 'YouTube Data API search for each term: Shorts under 180 s from the last 14 days in India, most viewed first, with view and subscriber numbers added. With no niche chosen it reads the most viewed Shorts of the last 1, 7 and 30 days instead.',
        prompts: [],
        input: 'A search term, for example "budget phone review". No niche: no term, three time windows.',
        output: json(videos),
        note: 'No prompt: this is the YouTube API. "ai" is a guess from the title, channel, description and tags.',
      },
      {
        title: '2. Search terms',
        what: 'The model suggests up to 3 search terms to fill what the profile\'s own keywords leave. With no niche it also sees the titles already found, and suggests other kinds of popular content.',
        prompts: ['discovery.nicheBriefs', 'discovery.dataNotice', 'discovery.terms', 'discovery.termsOpen', 'discovery.jsonReply'],
        input: json({ profile, popularNow: ['(no niche only) titles of the most viewed Shorts found so far'] }),
        output: json({ terms: ['best budget phones 2026 Hindi', 'AI tools for students', 'phone battery tips'] }),
        note: 'Niche run: `discovery.terms`. No-niche run: `discovery.termsOpen`. The niche a user picks on Home is sent as its longer description (`discovery.nicheBriefs`), not the bare word. The data notice goes between the prompt and the data JSON. With a Pollinations text model, `discovery.jsonReply` (with the real schema) is added after every discovery prompt in steps 2, 3, 5 and 6. Searching these terms (step 1 again) adds more videos.',
      },
      {
        title: '3. Names that repeat, search again',
        what: 'The model lists character, person or series names that repeat across the titles. Code keeps names used by 2 or more channels and searches the top 2 like a term.',
        prompts: ['discovery.dataNotice', 'discovery.names'],
        input: json({ niche: profile.niche, videos: [{ id: 'V1', title: 'iPhone vs Android battery test' }, { id: 'V2', title: 'AI tool writes your homework in 10 seconds' }] }),
        output: json({ names: [{ name: 'GPT-6', videoIds: ['V2', 'V7', 'V9'] }] }),
        note: 'In a niche run the niche is sent too, and names outside it are left out. No-niche runs send only the list of videos.',
      },
      {
        title: '4. Google Trends',
        what: 'Google Trends "Trending now" for India. Used only to mark a topic as timely.',
        prompts: [],
        input: 'The public Google Trends RSS feed, region IN.',
        output: json([{ term: 'iPhone 18', headline: 'iPhone 18 launch date leaked' }]),
        note: 'No prompt. If the feed fails the run continues with a note.',
      },
      {
        title: '4b. Google News headlines',
        what: 'Google News (public RSS, India edition, no key) is searched for the search terms and the idea, over the last 14 days. Each headline keeps its source and real publish date, so the topic step knows what is actually happening now and which news is current.',
        prompts: [],
        input: 'news.google.com/rss/search?q=<term> when:14d&hl=en-IN&gl=IN&ceid=IN:en (hl=hi for Hindi runs), for each search term and the first line of the idea.',
        output: json([{ id: 'N1', title: 'iPhone 18 Pro battery test results out', site: 'NDTV Gadgets 360', date: '2026-12-20' }]),
        note: 'No prompt. At most 30 headlines, newest first. If Google News fails the run continues with a note.',
      },
      {
        title: '5. Group videos into topics',
        what: 'The model groups the videos by story idea and writes an original title, angle and hook for each, with a format, how well it fits and why. It never gets or returns a view count.',
        prompts: ['discovery.dataNotice', 'formats.meaning', 'discovery.group', 'discovery.groupOpen'],
        input: json({ profile, allowedFormats: ['explainer', 'tips', 'news', 'story'], trends: [{ term: 'iPhone 18', headline: 'iPhone 18 launch date leaked' }], headlines: [{ id: 'N1', title: 'iPhone 18 Pro battery test results out', site: 'NDTV Gadgets 360', date: '2026-12-20' }], alreadyMade: ['Old topic title'], videos: videos.map((v) => ({ id: v.id, title: v.title, channel: v.channel, ...('ai' in v ? { ai: true } : {}) })) }),
        output: json({ topics: [{ title: 'Why your phone battery dies faster in summer', angle: 'Explain why heat wears out a battery, with one everyday example and one tip', hook: 'Your phone is not broken, it is hot', fit: 'high', fitReason: 'A tech tip many phone owners need', kind: 'explainer', timely: null, videoIds: ['V1'], newsIds: ['N1'], aboutIdea: false }] }),
        note: 'Niche run: `discovery.group`. No-niche run: `discovery.groupOpen`. `formats.meaning` is sent so the model knows what each format is.',
      },
      {
        title: '6. Study the story pattern',
        what: 'Up to 3 videos of the top story topic are given to the model as YouTube links. It describes only the shared structure, never the story.',
        prompts: ['discovery.pattern'],
        input: 'Up to 3 YouTube links: https://www.youtube.com/watch?v=V1 ...',
        output: json({ pattern: 'Hook in the first line, three short beats of complication, a twist at 70%, a one-line payoff.' }),
        note: 'Gemini models only (they can watch video). Skipped with the Pollinations text models, and the scripts are then written without a pattern.',
      },
      {
        title: '7. Rank and keep the best (code)',
        what: 'Code attaches the real numbers, drops banned, already-made and copied-title topics, hides low fit, and orders by fit, then confidence, timely, views per subscriber, views per day.',
        prompts: [],
        input: 'The topics from step 5 and the videos from step 1.',
        output: json([{ title: 'Why your phone battery dies faster in summer', kind: 'explainer', fit: 'high', confidence: 'High', channels: 3, timely: null, evidence: [{ videoId: 'V1', views: 182000, ageDays: 2 }] }]),
        note: 'No prompt.',
      },
      {
        title: '7b. Nothing trending for the idea: research it (agent)',
        what: 'When the user typed an idea and either YouTube had no recent Shorts at all (even with shorter terms, the niche text and 30 days) or none of the topics found is about the idea. A LangGraph agent searches with two tools, google_news (dated headlines) and web_search (LangSearch, article text), for at most 4 rounds, then writes topics whose facts cite source ids. Code then checks every fact: each cited source must exist, every number in a fact must appear in a cited source, and a news topic needs a source dated in the last 14 days. The user is told with a notice; the topics are picked automatically.',
        prompts: ['research.system', 'discovery.dataNotice', 'formats.meaning', 'research.toolNews', 'research.toolWeb', 'research.final'],
        input: json({ profile: { ...profile, niche: 'Money (saving, investing, personal finance...)', idea: 'RBI rate decision and home loan EMIs' }, allowedFormats: ['explainer', 'tips', 'news'], alreadyMade: [] }) + '\n\nTool call: google_news({"query": "RBI repo rate decision", "days": 14})\nTool result: [{"id": "S1", "title": "RBI hikes repo rate by 50 bps to 6%", "site": "CNBC-TV18", "date": "2026-12-04"}]',
        output: json({ latest: { what: 'RBI raised the repo rate by 50 bps to 6%', date: '2026-12-04', sourceId: 'S1' }, topics: [{ title: 'RBI raised the repo rate: what happens to your home loan EMI', angle: 'A higher repo rate makes a floating-rate EMI go up, unless the loan gets longer instead', hook: 'RBI raised the repo rate to 6%. Your EMI may follow.', kind: 'news', fit: 'high', fitReason: 'Fresh personal finance news', facts: [{ text: 'RBI raised the repo rate by 50 bps to 6% on 4 December.', sourceIds: ['S1'] }] }] }),
        note: 'Needs POLLINATIONS_API_KEY (the agent runs on the Pollinations text models) and LANGSEARCH_API_KEY for web_search; Google News needs no key. A fact that fails the check is dropped, and a topic left with no fact is dropped. The script for an idea topic gets `script.ideaFacts`: its checked facts are the only facts it may state.',
      },
    ],
  },
  {
    title: 'Part 2. Generation: making one short from a topic',
    intro: 'The pipeline makes each chosen topic into a script, a voice, pictures or video clips, and a finished video, then checks it.',
    steps: [
      {
        title: '8. Write the script',
        what: 'One request with the system line, the script rules, the storytelling pattern (if any), and the topic brief. The brief adds the topic\'s format rule, and a length override for Pro or a chosen length, remake notes, and the creator\'s own-voice note when they apply.',
        prompts: ['script.system', 'script.rules', 'script.clarityRules', 'script.formatRules', 'script.topicBrief', 'script.lengthOverride', 'script.proLengthOverride', 'script.ideaFacts', 'script.request'],
        input: json({ topic: { title: 'Who ate the last mango?', angle: 'A lion, a mouse and a crow argue in quick one-line exchanges about who ate the last mango.', hook: 'Who ate the last mango?', kind: 'meme' }, profile: { language: 'en', tone: 'funny, playful', audience: 'kids and families' }, lengthS: 10 }),
        output: json({
          hook: 'Who ate the last mango?', cta: 'Follow for more jungle fun', title: 'Who Ate the Last Mango?', language: 'en', delivery: 'dialogue', style: 'bright, playful cartoon, soft daylight, saturated colours', hashtags: ['#shorts', '#funny', '#animals'],
          characters: [
            { name: 'Leo Lion', look: 'a large golden lion wearing a green picnic apron', voice: { gender: 'male', age: 'adult', tone: 'warm, rumbly' } },
            { name: 'Milo Mouse', look: 'a tiny gray mouse wearing a teal vest', voice: { gender: 'female', age: 'child', tone: 'quick, squeaky' } },
          ],
          beats: [
            { text: 'Mouse, was it you?', speaker: 'Leo Lion', characters: ['Leo Lion', 'Milo Mouse'], visual: { kind: 'ai', query: 'picnic table', prompt: 'an empty plate on a picnic table under a tree, warm light' }, shot: { framing: 'medium', camera: 'push_in', focus: { x: 0.5, y: 0.5 } } },
            { text: 'Crow took it!', speaker: 'Milo Mouse', characters: ['Milo Mouse'], visual: { kind: 'ai', query: 'mouse', prompt: 'the mouse points up at a branch' }, impact: true },
          ],
        }) + '\n(shortened: a real script has 3 to 8 beats)',
        note: 'The model must answer in this JSON shape. A Pro short or a chosen length uses the shorter beat range (3 to 8). `script.clarityRules` is already the last part of `script.rules`; it is listed on its own for review.',
      },
      {
        title: '9. Free code lint',
        what: 'Counts what can be counted: a spoken sentence over 16 words, a hook over 12 words, a hook that teases a secret, written words nobody says.',
        prompts: [],
        input: 'The script from step 8 (hook and beat texts).',
        output: json(['The hook "A tiny bird took one crumb—and…" teases a secret or a surprise: say plainly what the short is about', 'The sentence "She followed and found Tavi beside…" is 17 words long: split it into sentences of at most 12 words']),
        note: 'No prompt. At most 4 problems, worst first.',
      },
      {
        title: '10. Clarity read',
        what: 'A second, faster model reads only the spoken words and says whether a 12-year-old in the audience would follow every line on first hearing.',
        prompts: ['checks.clarity'],
        input: 'The spoken lines, one scene per line, with a system line: the script\'s language, audience and tone.',
        output: json({ clear: false, problems: ['"Then the stranger had been placing them all night" does not follow from the line before: say who placed what'] }),
      },
      {
        title: '11. Comprehension test',
        what: 'A reader who sees only the spoken words (not the topic) says what the short is about and whether the hook was answered. Then that summary is compared with what the topic was meant to say.',
        prompts: ['checks.summary', 'checks.match'],
        input: 'Call 1: the spoken lines. Call 2: ' + json({ intended: 'Topic title. Topic angle.', summary: 'The viewer\'s one-sentence summary from call 1' }),
        output: 'Call 1: ' + json({ summary: 'Mira and a heron use one lantern to mark a path so everyone can find the way.', hookAnswered: false }) + '\nCall 2: ' + json({ match: false, gap: 'The summary misses the reveal that the stranger had been helping others all night.' }),
        note: 'An unanswered hook, or a mismatch with a stated gap, becomes a problem for the rewrite.',
      },
      {
        title: '12. Rewrite once',
        what: 'The problems from steps 9 to 11 (at most 6) are added to the same script request with the first draft. The script is written again once and is not checked again.',
        prompts: ['script.clarityRewrite'],
        input: json({ problems: ['(problems from the lint, the clarity read and the comprehension test)'], draft: 'The first draft\'s spoken lines' }),
        output: 'A new script in the same JSON shape as step 8.',
        note: 'Skipped when there is nothing to fix. A failed rewrite keeps the first draft.',
      },
      {
        title: '13. Safety check on the script, before anything paid',
        what: 'The model reads the finished script and rejects medical, financial, legal or political advice about the viewer\'s own case, promised results, hate and misinformation. The channel\'s banned topics are added when it has any. A rejected script is rewritten once with the reason; if it is still rejected, the short stops here and nothing is spent on voice, pictures or clips.',
        prompts: ['checks.policy', 'script.policyRewrite'],
        input: 'The whole script as JSON.',
        output: json({ ok: false, reason: 'Tells the viewer what to buy with their own savings' }),
        note: 'Moved here from after the render on 23 Dec 2026, so a rejected Pro short no longer pays for its clips first.',
      },
      {
        title: '14. Voice, one clip per scene',
        what: 'Each scene is spoken by the narrator or by the character the script names. The voice is picked from the catalog by the character\'s gender, age and tone. Where no ElevenLabs preset is that young or old, a delivery cue is put before the line. With "My voice" on, the user\'s own cloned voice reads the narrated scenes.',
        prompts: ['media.voiceCues', 'media.voiceSample'],
        input: json({ text: 'Crow took it!', voice: 'Milo Mouse (female, child, quick and squeaky)', language: 'en' }),
        output: 'An audio clip (WAV) of that line, trimmed, and its length in seconds.',
        note: 'No model prompt for the line itself: the text is sent as written. `media.voiceSample` is the sentence a user reads aloud to record "My voice".',
      },
      {
        title: '15. Word timings',
        what: 'Whisper listens to each voice clip and returns when each word starts and ends, so the captions match the voice.',
        prompts: [],
        input: 'The voice clip of one scene.',
        output: json([{ word: 'Crow', start: 0.12, end: 0.41 }, { word: 'took', start: 0.41, end: 0.66 }]),
        note: 'No prompt.',
      },
      {
        title: '16. Pictures (Basic) or video clips (Pro)',
        what: 'One picture or clip per scene. The prompt is the framing, then each character in the scene with their fixed look word for word, then the scene, then the look. The look is `style` from the script (chosen by the writer for this topic: a clean realistic photo for a phone, a storybook illustration for a children\'s story), with the fixed parts added by code (vertical 9:16, no text). Older scripts without a style, or a look forced with IMAGE_STYLE / VIDEO_STYLE, use the fallback look.',
        prompts: ['media.framing', 'media.requests', 'media.imageStyle', 'media.videoStyle'],
        input: 'Basic: "medium shot. Milo Mouse: a tiny gray mouse wearing a teal vest. the mouse points up at a branch, warm light, bright, playful cartoon, soft daylight, saturated colours, vertical 9:16 composition, no text". Pro: the same scene text, then ". bright, playful cartoon, soft daylight, saturated colours, smooth natural motion, vertical 9:16, no text, no subtitles", and the length of the scene\'s voice.',
        output: 'Basic: a 576×1024 picture (enlarged to 1080×1920). Pro: a silent 720p 9:16 MP4 clip as long as the scene\'s voice.',
        note: 'Every picture of one short uses the same seed so they share a look.',
      },
      {
        title: '17. Assemble and check the video',
        what: 'ffmpeg fits the clips to the voice, burns in captions, adds sound effects and a music bed, and normalises loudness. Then the checks run: length, hook timing, pace, captions, repetition, audio, format.',
        prompts: [],
        input: 'The scenes: pictures or clips, voice clips and word timings.',
        output: 'A 1080×1920 H.264 + AAC MP4 and a thumbnail.',
        note: 'No prompt.',
      },
    ],
  },
  {
    title: 'Part 3. Before a run: the channel profile',
    intro: 'These two run outside the discovery and generation flow above.',
    steps: [
      {
        title: 'A. Fill the channel profile',
        what: 'When a YouTube channel is linked, the model infers a short niche, the audience and the tone from its text.',
        prompts: ['profile.fill'],
        input: 'The channel\'s title, description and recent video titles.',
        output: json({ niche: 'budget student cooking', audience: 'college students in India', tone: 'friendly', language: 'hi' }),
      },
      {
        title: 'B. Enrich the profile (placeholder providers only)',
        what: 'The first call of a run with the sample providers. Explore answers this itself without a model.',
        prompts: ['profile.enrich'],
        input: 'The channel profile as JSON.',
        output: json({ keywords: ['budget meals', 'student recipes'], competitors: ['Fake Kitchen'], pillars: ['cheap', 'fast'] }),
      },
    ],
  },
]
