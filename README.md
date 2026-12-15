# Shorts Studio

AI pipeline that generates YouTube Shorts for connected channels. pnpm monorepo (Next.js web app, CLI, shared packages, Postgres).

## Run it on another machine

### 1. Prerequisites

| Tool | Version | Why |
|---|---|---|
| Git | any | clone the repo |
| Node.js | 20+ (developed on 24) | runtime |
| pnpm | 9+ (`npm i -g pnpm` or `corepack enable`) | package manager |
| Docker Desktop | any | runs Postgres (with pgvector) |
| ffmpeg | any recent | renders the sample videos; must be on `PATH`, or set `FFMPEG_PATH` |

### 2. Clone and install

```bash
git clone https://github.com/harshvardhan2025-code/shorts-studio.git
cd shorts-studio
pnpm install
```

### 3. Configure environment

Nothing is required for a first run. The defaults use fake providers and the local database below.

```bash
cp .env.example .env                          # optional: root settings (API keys, DATABASE_URL)
cp apps/web/.env.local.example apps/web/.env.local   # needed only for YouTube linking
```

On Windows PowerShell use `copy` instead of `cp`.

Key settings:

| Variable | Where | Notes |
|---|---|---|
| `PROVIDERS` | `.env`, `apps/web/.env.local` | `fake` = offline, no API keys, no cost. Leave as `fake` until you add real provider keys |
| `DATABASE_URL` | `.env` | Defaults to `postgres://shorts:shorts_dev_only@localhost:5433/shorts` (the docker DB). Change it to point at another Postgres |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | `apps/web/.env.local` | Only for connecting a YouTube channel. Setup steps in [docs/youtube-integration.md](docs/youtube-integration.md) |
| `TOKEN_ENC_KEY` | `apps/web/.env.local` | 32 bytes, base64. If empty in dev, one is generated into `data/dev-enc-key`. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |

### 4. Start the database and migrate

```bash
pnpm db:up        # starts Postgres in docker on port 5433
pnpm db:migrate   # creates the tables
```

### 5. Run

```bash
pnpm dev          # web app at http://localhost:3100
pnpm gen          # or run the generation pipeline from the CLI
```

### 6. Verify

```bash
pnpm typecheck
pnpm test
```

DB tests use `DATABASE_URL_TEST` (default `.../shorts_test` on the same server). Create that database first, e.g. `docker exec shorts-db createdb -U shorts shorts_test`.

## Things that do not travel with the clone

These are git-ignored on purpose, so a fresh machine starts clean:

- `.env`, `apps/web/.env.local`: recreate from the `.example` files.
- `data/`: generated videos, logs and the dev encryption key.
- **Connected YouTube accounts.** Tokens are encrypted with the key in `data/dev-enc-key` (or `TOKEN_ENC_KEY`), and stored in the database. A new machine has a new key and an empty database, so reconnect each channel.
- Google OAuth client: create your own, or add the new machine's redirect URI to the existing client in Google Cloud. Do not commit the `client_secret_*.json` download.

## Changing the setup for another environment

- **Different port or host:** change the port in the `dev` script in `package.json`, then set `GOOGLE_REDIRECT_URI` to match and register that exact URI in Google Cloud.
- **Different database:** set `DATABASE_URL` to your Postgres (needs the `pgvector` extension) and run `pnpm db:migrate`.
- **Real AI providers:** set `PROVIDERS` and the matching keys (`ANTHROPIC_API_KEY`, `PEXELS_API_KEY`, `ELEVENLABS_API_KEY`, ...) in `.env`. Spend per short is capped by `MAX_USD_PER_SHORT`.
- **Production hosting:** Postgres on Fly.io or Railway. See [docs/DEFERRED.md](docs/DEFERRED.md) for what is not built yet (sign-in, worker, scheduling).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `ffmpeg not found` | Install ffmpeg, or set `FFMPEG_PATH` to the binary |
| Connection refused on 5433 | Run `pnpm db:up`; check Docker is running and the port is free |
| `redirect_uri_mismatch` | Registered URI differs from `GOOGLE_REDIRECT_URI` (see [docs/youtube-integration.md](docs/youtube-integration.md)) |
| `TOKEN_ENC_KEY must be 32 bytes` | Regenerate with the command above |
| Env changes ignored | Restart `pnpm dev`; env is read at startup |

## Docs

- [docs/database.md](docs/database.md): schema and migrations
- [docs/youtube-integration.md](docs/youtube-integration.md): OAuth setup and flow
- [docs/DEFERRED.md](docs/DEFERRED.md): postponed work
- [docs/SOW-LLD-build-plan.docx](docs/SOW-LLD-build-plan.docx): scope, design and build plan
