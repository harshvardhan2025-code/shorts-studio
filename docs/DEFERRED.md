# Deferred items

What to do next, in priority order, is in [TODO.md](TODO.md).

Anything postponed from the SOW, with the reason and when to pick it up. Update as we go.

| Item | SOW ref | Reason deferred | Revisit when |
|---|---|---|---|
| Multi-user auth (Supabase, Google sign-in) | Step 5, R-25 | Prototype is single user; no value in proving the pipeline | Before closed beta (M3) |
| Billing, Razorpay (buying credits) | Step 14, R-20 | Usage-based credits are built (1 credit = $1, every paid call charged); only buying them is missing. "Add 5 test credits" stands in | M5 |
| Pro video (AI video clips per scene) | Video | Basic first, to learn real costs; Pro needs model research (see `backend/video/ARCHITECTURE.md` > Pro) | After Basic is proven live |
| Credit margin | Video | `CREDIT_MULTIPLIER` exists, default 1 (charged at cost) until real costs are known | With payments |
| Background music in shorts | Video | Not needed to prove Basic; licensing to check | After Basic |
| Same character across scenes (reference images) | Video | Cheap model has no reference input; needs a paid model | When paid balance is allowed |
| Check our cost numbers against Pollinations' usage history | Video | Needs a key with `account:usage`; voice cost is estimated at 25 tokens/s meanwhile | Before real prices |
| Deploy pipeline, staging/prod, Fly/Vercel, CI promote | Step 2, R-03/R-04 | Local-only prototype | Once pipeline quality/cost is proven |
| Google OAuth verification, YouTube audit | Step 0, R-01/R-12 | Weeks of lead time; only needed for other creators. Testing mode covers owner | Apply once a domain + privacy policy exist |
| Meta Business Verification, App Review | Step 0, R-02 | Same; dev mode covers owner's tester account | Same |
| Domain, privacy policy, terms | Step 0, R-23 | Required by reviews only | Before applying for approvals |
| Metrics polling and dashboard | Step 15 | Not needed to prove generation | After publishing works |
| Admin jobs page, Sentry, alerts | Step 16 | Console logs and DB rows suffice locally | Before beta |
| Remotion licence check | R-05 | Prototype/personal use; check before any commercial use | Before beta |
| Token refresh hardening, KMS | R-15 | libsodium secretbox with local key is enough for prototype | Before real users |
| RLS policies | Step 3 | Single user, no tenancy | With multi-user auth |
| Performance-based topic learning | v1.1 | Out of v1 per SOW | After v1 |
| Web UI polish / prototype port | Step 9 | CLI-first; UI after pipeline proven | After generation is proven |
| pg-boss + Postgres for jobs | Steps 3, 7 | Pipeline runs as in-process async steps with retry; queue only matters for timed publishing | Task 7 (scheduling) |
| Only 4 of the SOW's 14 tables exist (users, connected_accounts, channel_profiles, past_topics); runs, shorts, assets, checks, publications, metrics, ledger and quota tables | Step 3 | Added with the worker and scheduling, so each table arrives with the code that uses it | Task 7 |
| Real-provider adapters (Claude, YouTube search, Pexels, TTS, Pollinations, Remotion) | Task 5 | Need your API keys and voice choice (R-07, R-09) | Next |
| Backoff on step retries | Conventions | Retries are immediate in the prototype | Before real providers |
| In-memory run store in the web app (lost on restart) | Step 3 | Fine for a prototype; Postgres arrives with scheduling | Task 7 |
| Web run polling every 1.5 s, no Realtime | R-06 | Simplest; works | Before beta |
| Tailwind/shadcn, auth, profile editing/saving | Step 5, 9 | Plain CSS, one-page form for speed | After generation is proven |
| Pipeline runs inside the Next.js server process, not a separate worker | LLD | Quick; move to apps/worker with pg-boss | Task 7 |
| AES-256-GCM (node:crypto) for tokens instead of libsodium secretbox | R-15 | Same strength, no extra dependency; dev key auto-generated in data/ | Before real users (move key to a secret store) |
| YouTube Testing mode: link expires every 7 days; unaudited uploads are forced private | R-01, R-12 | Avoids verification/audit wait; reconnect flow handles expiry | Before other creators use it |
| Instagram accounts (the data model already supports them, with their own profile) | Task 6 | YouTube first | Next |
| Niche/audience/tone autofill from the channel needs the real LLM | Step 5 (profile.fill) | Fake LLM would invent values, so only name and language are filled until the Anthropic adapter exists | Task 5 (real providers) |
| PDF report: Devanagari text only renders if a system font is found (Nirmala on Windows, Noto on Linux); otherwise non-Latin characters print as "?" | R-21 | Avoids bundling a ~500 KB font for the prototype | Before deploy: bundle Noto Sans/Devanagari in the repo |
| PDF report samples the latest 50 videos, views are lifetime totals, no per-day or retention data | - | Analytics API needs another sensitive scope (yt-analytics.readonly) | Feedback loop (v1.1) |
| Profile fields (niche/audience/tone) no longer have defaults; Run needs name + niche | Step 5 | Only real channel data may fill a field | - |
| Request-access form for test users | docs/youtube-integration.md, option 3 | Closed beta can be handled by hand; Google has no API to add test users | Before closed beta (M3) |
| Branding page, privacy/terms pages, landing page, verification application | R-01, R-23 | Needs a domain; weeks of lead time | Start in parallel with next build steps |
| No sign-in: everything belongs to one local user (local@dev). Queries are already scoped by user id | Step 5, R-25 | Real auth (Supabase) is a separate piece of work; swap `currentUserId()` when it lands | Before closed beta |
| Row-level security policies | Step 3 | App-level scoping by user id exists; RLS adds defence in depth once real auth exists | With auth |
| Generated runs and shorts are held in memory (lost on restart); only profiles, accounts and used topics persist | Step 3 | Persisting shorts belongs with the worker and object storage | Task 7 |
| Niche embedding column exists but is never filled | Step 5 | Needs an embedding provider | Task 5 |
| Local test Postgres password is a fixed value | Deployment | Used only by local Docker | Before deploy |
| Sign-in is now our own work, not Supabase's (database is Postgres on Aiven) | Step 5, R-25 | Choose Auth.js, Better Auth or Clerk when auth starts | Before closed beta |
| Database backups and restore drill (check what the Aiven plan keeps) | Deployment | No backup commands of our own yet | Before any real user data |

| Sample video is a placeholder (ffmpeg text-on-gradient, silent audio, no real voice/clips) | Real TTS, stock/AI clips and Remotion rendering need paid provider keys; on hold by user decision | When real providers are connected |
| Videos stored on local disk (`data/videos`), served without auth; runs are in memory | Prototype; object storage + persisted shorts come with the worker/publishing step | With scheduling/publishing |
| Scheduling uses YouTube's own publish time (upload now as private + `publishAt`), no job queue | Simplest reliable option: YouTube publishes even if our app is off, and the owner can edit/delete in Studio | If Instagram or non-YouTube timed posting is added (pg-boss) |
| Deleting a scheduled video from inside the app | Needs the broader `youtube` scope (more sensitive, harder review). Owner deletes in Studio; the app detects it on page load ("Deleted on YouTube") | If users ask for it |
| Run progress is still in memory (a restart loses the live view of a run in progress); finished shorts are saved | Prototype; a worker would own runs | With the worker |
| No way to discard a generated short; no edit of an already-scheduled post; no daily cap for sample runs (sample costs nothing) | Not needed yet | When the library gets crowded |
| Videos that stay private after publish time (unaudited app) | Google restriction (R-12, verify) | After the YouTube API audit |
