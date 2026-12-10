# Deploying MusicAPI (Next.js + PostgreSQL — Option A)

This repository runs **MusicAPI v3.6.0** on **Next.js App Router + TypeScript + PostgreSQL (Drizzle ORM)** while keeping all original Python/Flask source files from [`raihan-rifat07/MusicAPI`](https://github.com/raihan-rifat07/MusicAPI) preserved at the root.

## Environment Variables

Copy `.env.example` to `.env` for local runs.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection URL (Neon, Railway, Supabase, or local Postgres) |
| `SPOTIFY_CLIENT_ID` | No | — | Enables full Spotify catalog search via Spotify Web API |
| `SPOTIFY_CLIENT_SECRET` | No | — | Paired with `SPOTIFY_CLIENT_ID` |
| `SPOTIFY_FULL_AUDIO` | No | `1` | Set to `0` to disable `/api/spotify/full-audio/<id>` |
| `LIRIQO_CLIENT_ID` | No | `musicapi-render-1` | Client ID sent to LiriQo synced lyrics API |
| `SOUNDCLOUD_CLIENT_ID` | No | *(auto-scraped)* | Override SoundCloud `client_id` if host IP is rate-limited |
| `YTDLP_BIN` | No | `yt-dlp` | Binary path for custom Video player (`/api/video/*`) |
| `SPOTDL_BIN` | No | `spotdl` | Optional binary path for Spotify full-audio matching |
| `YTDLP_NO_CHECK_CERT` | No | — | Set to `1` to bypass TLS checks in `yt-dlp` |
| `CF_CLEARANCE_URL` | No | — | Optional self-hosted Cloudflare clearance scraper base URL |
| `CF_CLEARANCE_AUTH_TOKEN` | No | — | Auth token for `CF_CLEARANCE_URL` |
| `COLLECTOR_URL` / `STATS_KEY` | No | — | Optional webhook forwarding for request telemetry |

## Option 1: Render + Neon (Free Tier)

1. Create a free PostgreSQL database at [Neon](https://neon.tech) (Singapore region recommended) and copy the connection string (`DATABASE_URL`).
2. In [Render](https://render.com), click **New → Blueprint** (or **New → Web Service**) and select this repository.
3. Render detects `render.yaml` + `Dockerfile` automatically (includes `yt-dlp` for the Video tab and auto-runs `npx drizzle-kit push --force` on boot).
4. Paste your Neon connection string into `DATABASE_URL` and deploy.
5. Verify `/api/health` returns `{"ok":true,"app":"MusicAPI","version":"3.6.0","db":true,...}`.

## Option 2: Railway (All-in-One)

1. Create a new Railway project from this GitHub repository (uses `Dockerfile` automatically).
2. Click **+ New → Database → Add PostgreSQL**.
3. Set `DATABASE_URL=${{Postgres.DATABASE_URL}}` on the web service.
4. Set health check path to `/api/health` and generate a public domain.

## Option 3: Docker / VPS

```bash
docker build -t musicapi .
docker run -d --name musicapi -p 3000:3000 \
  -e DATABASE_URL="postgresql://user:pass@host:5432/dbname?sslmode=require" \
  musicapi
```

## Option 4: Vercel + Neon (Audio Only)

1. Import this repo in Vercel (`vercel.json` is configured for Next.js).
2. Add `DATABASE_URL` pointing to Neon Postgres.
3. Push the schema once from your machine:
   ```bash
   DATABASE_URL="your_neon_url" npx drizzle-kit push
   ```
4. Note: Serverless deployments do not include `yt-dlp` (so the Video toggle won't play), and long MP3 downloads may hit Hobby timeout limits.

## Legacy Python / Flask Files

The original Flask manifests are preserved as `Dockerfile.python`, `render.python.yaml`, and `vercel.python.json`, with the original static asset minifier manifests at `scripts/musicapi-assets.package.json` and `scripts/musicapi-assets.package-lock.json`.
