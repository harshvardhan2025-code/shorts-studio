# One image runs the whole app: the Next.js server (pages, API, scheduler). Railway builds it from the repo root.
FROM node:22-bookworm-slim

# ffmpeg makes the videos; the Noto fonts draw Hindi captions and the PDF report.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fontconfig fonts-noto-core ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable
WORKDIR /app

# Dependencies first, so a code-only change reuses this layer.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY backend/explore/package.json backend/explore/
COPY backend/video/package.json backend/video/
COPY packages/accounts/package.json packages/accounts/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/pipeline/package.json packages/pipeline/
COPY packages/providers/package.json packages/providers/
COPY packages/report/package.json packages/report/
RUN pnpm install --frozen-lockfile

COPY . .
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

# Mount the Railway volume at /data. Videos and anything else the app writes go there.
ENV DATA_DIR=/data VIDEO_DIR=/data/videos
EXPOSE 3100
# Railway sets PORT. The database migrations run when the server starts.
CMD ["sh", "-c", "cd apps/web && ./node_modules/.bin/next start -p ${PORT:-3100} -H 0.0.0.0"]
