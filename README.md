# Shorts Studio

AI pipeline that generates YouTube Shorts for connected channels. pnpm + Turborepo monorepo (Next.js web app, feature packages, shared packages, Postgres).

## Layout

```
apps/          things you run
  web/           Next.js UI + thin API routes             @shorts/web
backend/       product features, each with ARCHITECTURE.md
  explore/       topic discovery and scripts              @shorts/explore
  video/         Basic and Pro video, usage               @shorts/video
packages/      shared building blocks, no feature logic
  core/          types, schemas, checks, pricing, paths   @shorts/core
  db/            schema, migrations, queries, credits     @shorts/db
  providers/     provider interfaces, fakes, cost meter   @shorts/providers
  pipeline/      runs the steps in order                  @shorts/pipeline
  accounts/      YouTube sign-in and tokens               @shorts/accounts
```

Each package has its own `package.json` and `tsconfig.json`. Outside library versions are set once in `pnpm-workspace.yaml` (`catalog:`). To work on one package: `pnpm --filter @shorts/video test`.

## Run it on another machine

### 1. Prerequisites

| Tool | Version | Why |
|---|---|---|
| Git | any | clone the repo |
| Node.js | 20+ (developed on 24) | runtime |
| pnpm | 10 (`corepack enable` picks the version in `package.json`) | package manager |
| An Aiven Postgres service | any plan | the database (needs the pgvector extension, which Aiven provides) |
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
| `POLLINATIONS_API_KEY` | `apps/web/.env.local` | Real topics, scripts, voice, pictures and captions. Without it (and without `GEMINI_API_KEY`) runs are free placeholder "sample" runs, offline |
| `DATABASE_URL` | `apps/web/.env.local` | Required. The Aiven Service URI |
| `DATABASE_CA_CERT` | `apps/web/.env.local` | Path to the Aiven CA certificate (`data/aiven-ca.pem`), used to verify the server |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | `apps/web/.env.local` | Only for connecting a YouTube channel. Setup steps in [docs/youtube-integration.md](docs/youtube-integration.md) |
| `TOKEN_ENC_KEY` | `apps/web/.env.local` | 32 bytes, base64. If empty in dev, one is generated into `data/dev-enc-key`. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |

### 4. Migrate the database

```bash
pnpm db:migrate   # creates the tables on Aiven
```

### 5. Run

```bash
pnpm dev          # web app at http://localhost:3100
```

### 6. Verify

```bash
pnpm typecheck    # every package, through Turborepo
pnpm test         # every package
```

DB tests run on the same Aiven service in their own databases (`DATABASE_URL`'s name plus `_test`, created on first run), never in the app's data. Set `DATABASE_URL_TEST` to use another name (it must contain "test").

## Things that do not travel with the clone

These are git-ignored on purpose, so a fresh machine starts clean:

- `.env`, `apps/web/.env.local`: recreate from the `.example` files.
- `data/`: generated videos, logs and the dev encryption key.
- **Connected YouTube accounts.** Tokens are encrypted with the key in `data/dev-enc-key` (or `TOKEN_ENC_KEY`), and stored in the database. A new machine has a new key and an empty database, so reconnect each channel.
- Google OAuth client: create your own, or add the new machine's redirect URI to the existing client in Google Cloud. Do not commit the `client_secret_*.json` download.

## Changing the setup for another environment

- **Different port or host:** change the port in the `dev` script in `package.json`, then set `GOOGLE_REDIRECT_URI` to match and register that exact URI in Google Cloud.
- **Different database:** set `DATABASE_URL` to another Aiven (or any Postgres with the `pgvector` extension) and run `pnpm db:migrate`.
- **Real AI services:** set `POLLINATIONS_API_KEY` in `apps/web/.env.local`; that switches runs from placeholders to real topics, scripts, voice and pictures. Spend per short is capped by `MAX_USD_PER_SHORT` and per channel per day by `MAX_USD_PER_DAY`.
- **Production hosting:** the database is Postgres on Aiven (see [docs/database.md](docs/database.md)); web app hosting is not decided. See [docs/DEFERRED.md](docs/DEFERRED.md) for what is not built yet. Sign-in is with Google and uses the same OAuth client and redirect URI as channel linking. Scheduled shorts are uploaded by the running web server, so keep it on (`SCHEDULER=off` stops a machine from publishing).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `ffmpeg not found` | Install ffmpeg, or set `FFMPEG_PATH` to the binary |
| `DATABASE_URL is not set` or cannot connect | Set `DATABASE_URL` and `DATABASE_CA_CERT` in `apps/web/.env.local` from the Aiven console |
| `redirect_uri_mismatch` | Registered URI differs from `GOOGLE_REDIRECT_URI` (see [docs/youtube-integration.md](docs/youtube-integration.md)) |
| `TOKEN_ENC_KEY must be 32 bytes` | Regenerate with the command above |
| Env changes ignored | Restart `pnpm dev`; env is read at startup |

## Docs

- [docs/database.md](docs/database.md): schema and migrations
- [docs/youtube-integration.md](docs/youtube-integration.md): OAuth setup and flow
- [docs/DEFERRED.md](docs/DEFERRED.md): postponed work
- [docs/SOW-LLD-build-plan.docx](docs/SOW-LLD-build-plan.docx): scope, design and build plan
