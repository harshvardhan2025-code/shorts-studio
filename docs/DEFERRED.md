# Deferred items

What to do next, in priority order, is in [TODO.md](TODO.md).

Anything postponed from the SOW, with the reason and when to pick it up. Update as we go.

| Item | SOW ref | Reason deferred | Revisit when |
|---|---|---|---|
| Whole discovery as a LangGraph graph, saved per step | - | Only the idea research runs as a LangGraph agent (23 Dec 2026); the main discovery steps stay plain code, with Google News added as a step. Moving them into a graph, with a Postgres checkpointer so Continue resumes inside discovery, adds little until Ask me mode returns | Ask me mode is unlocked, or discovery needs branching beyond the research fallback |
| Checking what a research fact claims, not only its numbers | - | `checkResearch` checks citations and numbers in code; a second model reading each fact against its source would cost a call per topic | A wrong claim with right numbers shows up in a real run |
| Sign-in with an emailed one-time code | Step 5 | Google sign-in only for now (built, our own sessions, no Supabase) | Needs an email service |
| Billing, Razorpay (buying credits) | Step 14, R-20 | Usage-based credits are built (1 credit = $1, every paid call charged); only buying them is missing. "Add 5 test credits" stands in | M5 |
| Three candidate pictures per scene, with a vision model picking the best | Video | Triples picture cost (a short from about $0.03 to about $0.05) and needs a vision model on free credit, which has not been checked | If bad pictures (garbled text, broken hands) turn out to be common in real shorts |
| Reference-image model for character shots, 2.5D cutout motion | Video | Depends on which image models the gateway offers and what they cost; cutouts are a larger build. Characters are kept consistent by repeating one fixed look in every prompt for now | If characters still drift between scenes after the fixed-look prompts |
| Characters that move their mouths (lip-sync) in Pro clips | Video | Dialogue voices now work (`script.delivery`), but the clips are silent text-to-video, so the picture does not show anyone talking. Route: run our voice audio and the clip through a lip-sync model (`prunaai/p-video-2-pro-lipsync`, about $0.025/s) on speaking scenes. Needs a paid spike on the real characters (animals may not work), about $0.10 to $0.30. Spike tried 23 Dec 2026 (`experiments/lipsync-spike.ts`): the call was refused with 402 because lip-sync reserves $1.50 on the key (60 s at $0.025 as the most it could bill, and `duration` cannot be set), while the key had $0.405 left. Each lip-sync call needs a key budget of at least $1.50 free, though a 3 s scene bills about $0.07 | After a spike on 2 scenes passes |
| Credit margin | Video | `CREDIT_MULTIPLIER` exists, default 1 (charged at cost) until real costs are known | With payments |
| Run settings beyond n, pro, niche, language, tone, audience, idea and length (idea and length built 23 Dec 2026): music, voice | Voice, Video | The settings object, its storage and the estimate are built; each of these needs its own backend change first (B3 to B7 in the plan) | Next |
| Starting each Pro clip as soon as its own voice is ready (today voices finish first, then clips run in parallel) | Video | Small gain: voices take seconds, clips take minutes | If the voice step becomes slow (voice cloning) |
| Run settings are not stored with a short, so a remake of a test short uses the defaults (and the script's language) unless the request sends settings | Video | The short row has no settings column; channel remakes use the channel's saved defaults | When the run form is built |
| Background music in shorts | Video | Not needed to prove Basic; licensing to check | After Basic |
| Same character across scenes (reference images) | Video | Cheap model has no reference input; needs a paid model | When paid balance is allowed |
| Voice catalogs: premium ages and tags are from ElevenLabs' descriptions and not checked by ear; no child or old-woman ElevenLabs preset (a delivery cue stands in); base clips for both languages made once, no "my own voice" yet ([plan](superpowers/plans/2026-12-22-voice-cloning.md)); narration and dialogue inside one beat; two same-kind characters can share a voice | Video | Voices came from the 22 Dec 2026 experiments; the owner preferred ElevenLabs | After listening to real shorts |
| My voice: a voice cannot cross languages (one recording per language); a clip labelled with the wrong language is not caught for an upload; one voice per language and no per-run choice (the switch and the note are account-wide); no "try my voice on a sample sentence" button; narration and the user's voice cannot share a beat; only the first 30 s of a clip are used | Video | Cloning is `zonos3-mini` `reference_audio`, which copies the recording's language and tone. See `backend/video/ARCHITECTURE.md` | If users ask, or a model that speaks across languages is found |
| Check our cost numbers against Pollinations' usage history | Video | Needs a key with `account:usage`; voice cost is estimated at 25 tokens/s meanwhile | Before real prices |
| Deploy pipeline, staging/prod, Fly/Vercel, CI promote | Step 2, R-03/R-04 | Local-only prototype | Once pipeline quality/cost is proven |
| Google OAuth verification, YouTube audit | Step 0, R-01/R-12 | Weeks of lead time; only needed for other creators. Testing mode covers owner | Apply once a domain + privacy policy exist |
| Meta Business Verification, App Review | Step 0, R-02 | Same; dev mode covers owner's tester account | Same |
| Domain, privacy policy, terms | Step 0, R-23 | Required by reviews only | Before applying for approvals |
| Watch time per short, and which topic types do best (Analytics "Coming soon") | Step 15 | Views are read with the access we have; watch time needs the `yt-analytics.readonly` scope | With the feedback loop |
| Admin jobs page, Sentry, alerts | Step 16 | Console logs and DB rows suffice locally | Before beta |
| Remotion licence check | R-05 | Prototype/personal use; check before any commercial use | Before beta |
| Token refresh hardening, KMS | R-15 | libsodium secretbox with local key is enough for prototype | Before real users |
| RLS policies | Step 3 | Single user, no tenancy | With multi-user auth |
| Performance-based topic learning | v1.1 | Out of v1 per SOW | After v1 |
| pg-boss job queue | Steps 3, 7 | Publishing uses our own small queue (`scheduled_posts`, checked every 30 s inside the web server) | If more than one server, or Instagram publishing |
| Only 4 of the SOW's 14 tables exist (users, connected_accounts, channel_profiles, past_topics); runs, shorts, assets, checks, publications, metrics, ledger and quota tables | Step 3 | Added with the worker and scheduling, so each table arrives with the code that uses it | Task 7 |
| Real-provider adapters (Claude, YouTube search, Pexels, TTS, Pollinations, Remotion) | Task 5 | Need your API keys and voice choice (R-07, R-09) | Next |
| Backoff on step retries | Conventions | Retries are immediate in the prototype | Before real providers |
| In-memory run store in the web app (lost on restart) | Step 3 | Fine for a prototype; Postgres arrives with scheduling | Task 7 |
| Web run polling every 1.5 s, no Realtime | R-06 | Simplest; works | Before beta |
| Tailwind/shadcn | Step 5, 9 | Plain CSS with design tokens (Holo light and dark) | If the UI grows much further |
| Design deviations kept on purpose: Welcome has no Pricing / How it works links (no such pages); Analytics "Last 30 days" is a label, not a dropdown (30 days is the only range); all-channel Calendar is in the avatar menu, not the top bar; Usage chart colours keep the contrast-checked set instead of the pastel ones; Watch screen has no Change platforms button (YouTube only); Run schedule step has no Post now (use the Shorts page) | UI design pass | Each would be a dead control or lower contrast today | When those pages / ranges / platforms exist |
| Pipeline runs inside the Next.js server process, not a separate worker | LLD | Quick; move to apps/worker with pg-boss | Task 7 |
| AES-256-GCM (node:crypto) for tokens instead of libsodium secretbox | R-15 | Same strength, no extra dependency; dev key auto-generated in data/ | Before real users (move key to a secret store) |
| YouTube Testing mode: link expires every 7 days; unaudited uploads are forced private | R-01, R-12 | Avoids verification/audit wait; reconnect flow handles expiry | Before other creators use it |
| Instagram (marked "Coming soon" in the app) | Task 6 | YouTube first. Each platform is a separate account with its own profile, so one channel cannot yet post to both, and there is no per-platform switch on a short | When Instagram publishing starts |
| Niche/audience/tone autofill from the channel needs the real LLM | Step 5 (profile.fill) | Fake LLM would invent values, so only name and language are filled until the Anthropic adapter exists | Task 5 (real providers) |
| Profile fields (niche/audience/tone) no longer have defaults; Run needs name + niche | Step 5 | Only real channel data may fill a field | - |
| Request-access form for test users | docs/youtube-integration.md, option 3 | Closed beta can be handled by hand; Google has no API to add test users | Before closed beta (M3) |
| Branding page, privacy/terms pages, landing page, verification application | R-01, R-23 | Needs a domain; weeks of lead time | Start in parallel with next build steps |
| Row-level security policies | Step 3 | App-level scoping by user id exists; RLS adds defence in depth once real auth exists | With auth |
| Generated runs and shorts are held in memory (lost on restart); only profiles, accounts and used topics persist | Step 3 | Persisting shorts belongs with the worker and object storage | Task 7 |
| Niche embedding column exists but is never filled | Step 5 | Needs an embedding provider | Task 5 |
| Database backups and restore drill (check what the Aiven plan keeps) | Deployment | No backup commands of our own yet | Before any real user data |

| Sample video is a placeholder (ffmpeg text-on-gradient, silent audio, no real voice/clips) | Real TTS, stock/AI clips and Remotion rendering need paid provider keys; on hold by user decision | When real providers are connected |
| Videos stored on local disk (`data/videos`), served only to their owner; runs are in memory | Prototype; object storage comes with deployment. A second machine on the same database cannot publish the first one's videos | Before deploy |
| Publishing needs the app to be running: a short is uploaded 10 minutes before its time. Up to 24 h late it goes out when the app is back; after that it is marked failed | Lets a scheduled short be moved or cancelled without the wider `youtube` permission | With a hosted server or worker |
| Changing or deleting a video that is already on YouTube (the last 10 minutes before posting, and after) | Needs the broader `youtube` scope (more sensitive, harder review). The app links to YouTube Studio | If users ask for it |
| Run progress is still in memory (a restart loses the live view of a run in progress); finished shorts are saved | Prototype; a worker would own runs | With the worker |
| No daily spend cap for sample runs | Sample runs cost nothing real | - |
| Videos that stay private after publish time (unaudited app) | Google restriction (R-12, verify) | After the YouTube API audit |
| A run stopped by a service failure is not retried on its own | Design asked for 30 minutes of retries; left out by decision. Finished shorts are kept and the user can run again | If outages become common |
| Email and push notifications (in-app only) | Needs an email service and push setup | Before closed beta |
| Terms and Privacy pages (named on the landing page as coming soon) | Needs a domain and text | Before applying for Google verification |
| Railway deploy has not been run yet; the Dockerfile has not been built end to end (Docker was not running on the dev machine) | `docs/deploy.md` has the steps | First deploy |
| Stopping free-credit farming (a new Google account can claim 1 credit each) | Design lists options: verified phone number, one credit per device, or a smaller sign-up credit. Decided on 21 Dec 2026: 1 credit per Google account for now, risk accepted while testing | Before closed beta, or when sign-ups cost real money |
| Test run: Instagram trends, and choosing which test shorts move to which channel | Instagram trends need the Instagram API. All test shorts move to the first linked channel (screen 04) | With Instagram, or if users ask |
| Image is not slimmed (full workspace install, dev dependencies included) | Simplest build that works | If build time or image size becomes a problem |
| Real tune / music-led shorts (a bhajan or song with its own tune, as the viral Radha Krishna videos are) | Basic makes a narrated, illustrated short. No-niche Explore now finds music topics (kind "music") and writes them as a devotional story or verse told with its meaning, because a tune needs a music source or a music model | When a music provider is chosen |
| Email verification and password reset for email + password accounts | Sign-up does not check the email is real, yet they get the 1 free sign-up credit like Google accounts, so fake addresses can farm credits (decided 22 Dec 2026, for now). Failed log-ins are limited in memory per address and email | Before closed beta, with an email sender |
| Ask me (human) mode: pick topics, edit or add topics, find more | Explore | Locked on 23 Dec 2026 so the only user input is the Input step. Unlock with `NEXT_PUBLIC_HUMAN_MODE=on`; the pause, decision API and screen are built. Editing topic wording and adding your own topic are not built. |
