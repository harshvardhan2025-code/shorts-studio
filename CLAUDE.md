# Shorts Studio

AI pipeline that generates YouTube Shorts per connected channel (profile -> topics -> script -> assets -> checks -> publish). pnpm monorepo, TypeScript.

## Layout
pnpm workspace + Turborepo. Every folder under `apps/`, `backend/` and `packages/` is a package named `@shorts/<folder>` with its own `package.json` (dependencies, `test`, `typecheck`) and `tsconfig.json` extending `tsconfig.base.json`. Packages are TypeScript source (`exports` -> `./src/index.ts`), no build step. Internal dependencies use `workspace:*`; outside libraries use `catalog:` (versions live once, in `pnpm-workspace.yaml`).
- `apps/web` - Next.js UI + thin API routes (dev on port 3100). The only app.
- `packages/core` - shared types/schemas; `prompts` - every prompt sent to a model (discovery, script, checks, pictures, clips, voice cues) in one place, with a generated `README.md` to review them (`pnpm --filter @shorts/prompts docs`); `pipeline` - generation steps; `providers` - LLM/media/TTS providers (placeholders when no API keys are set, so everything runs offline); `accounts` - connected accounts/tokens; `db` - Drizzle schema + migrations
- `backend/` - server-side feature logic (no HTTP). `explore/` = topic discovery and scripting, documented in `backend/explore/ARCHITECTURE.md`; `video/` = video generation (Basic built, Pro to research) and credits, documented in `backend/video/ARCHITECTURE.md`
- `experiments/` - throwaway research scripts and pages, not part of the app
- `docs/` - SOW/LLD, `TODO.md` (prioritised next steps), `DEFERRED.md` (postponed work), `database.md`, `youtube-integration.md`, `pollinations.md` (voice/image/timing models, curls), `samples/`, `superpowers/` (specs and plans)
- `data/` - local dev artifacts (videos, logs, dev key). Git-ignored.

## Commands
`pnpm test` | `pnpm typecheck` (both run in every package via Turborepo) | `pnpm dev` | `pnpm db:generate` | `pnpm db:migrate`

## Rules
- Never commit secrets: `.env*`, `client_secret_*.json`, `data/`. Copy `.env.example` to `.env`.
- Every DB query is scoped by user id (`currentUserId` in `apps/web/lib/accounts.ts`); there is no real auth yet.
- Postponed work is tracked in `docs/DEFERRED.md`; update it when deferring something.
- Prompts are written only in `packages/prompts`, never inline in a feature file. After changing one, run `pnpm --filter @shorts/prompts docs` (a test fails when the README is stale).
- Any change to Explore updates `backend/explore/ARCHITECTURE.md` (steps, examples, change log) in the same change. Same for video generation and credits with `backend/video/ARCHITECTURE.md`.
- Pipeline explainer artifact: the interactive flow map of Explore and video generation is the Claude artifact "Shorts Studio pipeline explorer" (https://claude.ai/artifact/5y33tvyWx1KLT79iYhGgxz, slug `28377814-d6d2-4477-bc2a-c65c58ae78a3`). Whenever a change touches topic discovery or video generation (a step added, removed or reordered, a model, price, limit, rule, prompt or check changed), update that artifact in the same change, along with the ARCHITECTURE.md, and bump its "as of" date. It is a hand-kept visual, not generated from code, and it is not part of the app: do not add a page for it to `apps/web`.
- Database: cloud Postgres on Aiven (not Supabase), set by `DATABASE_URL` and `DATABASE_CA_CERT` in `apps/web/.env.local`. No local Postgres or Docker database: tests also run on Aiven, in their own `<name>_test` database, never the app's data. See `docs/database.md`.
- UI layout: never put a bordered card inside a card (use `.sub` for a soft panel, `.tblwrap` for a table inside a card); give headings room above rows; check pages at 1280px and 820px wide before calling UI done.
