# TODO (YouTube first)

Priority order. Instagram linking and the Google-verification work stay behind these. `DEFERRED.md` records what was postponed and why; this file is what to do next.

Status of what already works (so these items start from a known place): YouTube link and channel info, per-account profiles in Postgres, sample pipeline (Discover, Generate, Checks) with placeholder videos, saved shorts and run history, scheduling by uploading to YouTube as private with a publish time, status sync (Scheduled, Published, Deleted on YouTube).

## 1. Backup and restore commands
- **Why:** we own the backups now that Postgres is on Aiven (see `database.md`). Do this before putting real data anywhere.
- **Scope:** `pnpm db:backup` (pg_dump to a timestamped file) and `pnpm db:restore <file>`; a restore test against `shorts_test`; document where backups are stored and how often they run when hosted.
- **Done when:** a backup restores into an empty database and `pnpm test` passes against it.

## 2. Real login
- **Why:** everything is scoped by `currentUserId()` in `apps/web/lib/accounts.ts`, which returns the stub user `local@dev`. On a public address anyone could schedule uploads to the connected channel. Must exist before hosting.
- **Scope:** sign-up and sign-in (email link or Google), sessions, replace the stub in that one function, protect every `/api` route and page, keep the per-user scoping that already exists in the queries. Billing stays out.
- **Done when:** two users cannot see or touch each other's accounts, shorts, runs or posts (add tests for it), and logged-out requests are rejected.

## 3. Host the web app
- **Why:** the database is already on Aiven (moved 17 Dec 2026); the app and videos still run on one machine.
- **Scope:** set `DATABASE_URL`, `DATABASE_CA_CERT`, `TOKEN_ENC_KEY` (a real key, kept outside the repo), the Google client ID and secret, and the redirect URI for the hosted address; schedule backups from item 1; deploy the web app.
- **Done when:** the hosted app links a channel and schedules a short end to end, and a backup has been restored once as a drill.
- **Depends on:** 1 and 2.

## 4. Real video generation, discovery and a background worker
Done together, because they share the provider keys and the worker.
- **Worker (first):** runs currently live in web-server memory, so a restart loses a run that is in progress. Real generation takes minutes per short and costs money. Add a job queue (pg-boss on the same Postgres) with retries and resume, and move run execution out of the request process. Keep the existing one-run-per-account rule and the daily spend cap (`MAX_USD_PER_DAY`).
- **Remove the render limit when the worker lands:** `apps/web/lib/render-limit.ts` lets only `MAX_RENDERS` (default 1) videos be assembled at once on the web server, because one render peaks near 500 MB and the smallest Railway plan has 1 GB. It lives in server memory, so it only works with one server and is lost on a restart. Delete it (and its use in `lib/store.ts` and `lib/remake.ts`) once renders run in the worker, and set the queue's concurrency to what the worker's memory allows. Also show "waiting for a free slot" on the run page while a render waits.
- **Discovery:** built, see [Explore](../backend/explore/ARCHITECTURE.md). Still to do: add `GEMINI_API_KEY` and verify it live. YouTube allows 100 searches a day per project; a run uses up to 5.
- **Video generation:** Basic is built (Hindi/English voice per scene, one picture per scene, captions, synced; paid from usage-based credits with a Usage page): see [video architecture](../backend/video/ARCHITECTURE.md). Still to do: watch a few live shorts and tune; research and build Pro (AI video clips).
- **Done when:** a run with `POLLINATIONS_API_KEY` set produces real shorts for the Hindi animal profile, stays under the per-short and daily caps, and survives a server restart mid-run.

## 5. Google verification (only when other people will connect)
- **Why:** the app is in Testing mode: at most 100 listed test users, and logins expire after 7 days (weekly reconnect). Uploads from unaudited projects may be forced private (SOW R-01, R-12). Your first scheduled upload reported public on YouTube, so check whether this applies to you before spending effort here.
- **Scope:** domain, privacy policy and terms pages, branding, OAuth verification, then the YouTube API compliance audit and a quota extension if needed.
- **Done when:** another person outside the test-user list can connect and upload.
- **Needs:** a domain (comes with item 3).

## Also worth doing (not blocking the five)
- YouTube's policy on mass-produced or repetitive content can cost monetisation. Keep the AI label, add variety checks, and keep the human approval at the Shorts step.
- Discard a generated short; edit a scheduled post; custom thumbnails (the renderer already makes one, it is not stored or uploaded).
- Error logging and alerts; a browser test for the schedule flow (the real upload has been exercised by hand only).
- Feed published shorts' views back into topic choice.
- Instagram linking (on hold by decision).

## Premium features and the Home trial
See [TODO-premium-features.md](TODO-premium-features.md): run settings, length, music, voices, character consistency, speaking characters, Pro cost fixes and the Home UI.
