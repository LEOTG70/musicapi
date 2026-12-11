# Option A — MusicAPI (Next.js + PostgreSQL) Production Container
# Includes Python 3 + yt-dlp so the Now Playing Video player works out of the box.
# The original Python/Flask Dockerfile is preserved in Dockerfile.python.

FROM node:20-slim AS base
WORKDIR /app

# 1. Install Node dependencies
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 2. Build Next.js production bundle
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# 3. Minimal production runner with optional yt-dlp binary
FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# ffmpeg is required for audio extraction; spotdl powers /api/spotify/full-audio.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-pip ffmpeg ca-certificates curl \
  && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && pip install --no-cache-dir --break-system-packages spotdl \
  && rm -rf /var/lib/apt/lists/*

# Keep the bundled binaries on PATH and point the app at them explicitly.
ENV YTDLP_BIN=/usr/local/bin/yt-dlp \
    SPOTDL_BIN=/usr/local/bin/spotdl \
    SPOTIFY_FULL_AUDIO=1

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/templates ./templates
COPY --from=builder /app/src/db ./src/db
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/tsconfig.json ./tsconfig.json

EXPOSE 3000

# Automatically sync the Drizzle schema before starting the server
CMD ["sh", "-c", "npx drizzle-kit push --force && exec npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
