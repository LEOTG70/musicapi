# Deploying MusicAPI (Next.js + PostgreSQL — Option A)

This repository runs **MusicAPI v3.6.0** on **Next.js App Router + TypeScript + PostgreSQL (Drizzle ORM)** while keeping all original Python/Flask source files from [`raihan-rifat07/MusicAPI`](https://github.com/raihan-rifat07/MusicAPI) preserved at the root.

It supports both:
- **Split Deploy (Recommended if using Vercel + Render):** Frontend UI + `/static/*` on **Vercel**, API + `yt-dlp` on **Render**, PostgreSQL on **Neon**.
- **Single-Host Deploy:** Both UI and API served together from **Render**, **Railway**, or a **VPS**.

---

## Split Deploy: Neon (DB) + Render (API) + Vercel (Frontend)

### Step 1: Create the Database (Neon — Free)
1. Sign in at [Neon](https://neon.tech) and create a project (choose **AWS Asia Pacific — Singapore** for lowest latency to JioSaavn & Gaana).
2. Copy the pooled connection string (`postgresql://...sslmode=require`).

### Step 2: Deploy the API (Render — Free)
1. Go to [Render](https://render.com) → **New → Web Service** (or **New → Blueprint**) and connect this GitHub repo.
2. Settings (auto-filled if using Blueprint / `render.yaml`):
   - **Runtime / Language:** `Docker`
   - **Dockerfile Path:** `./Dockerfile`
   - **Region:** `Singapore`
   - **Branch:** `main`
   - **Instance Type:** `Free`
   - **Health Check Path:** `/api/health`
3. Add **Environment Variables** on Render:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = *(your Neon connection string)*
   - `CORS_ORIGIN` = `*` *(lock this down to `https://your-app.vercel.app` once Step 3 finishes)*
   - **Do NOT set `NEXT_PUBLIC_API_URL` on Render.**
4. Deploy! The container installs `yt-dlp` (for the Video tab) and automatically runs `npx drizzle-kit push --force` before starting the server.
5. Copy your Render service URL (e.g. `https://musicapi-xxxx.onrender.com`) and verify `https://musicapi-xxxx.onrender.com/api/health` returns `{"ok":true,"app":"MusicAPI","version":"3.6.0","db":true,...}`.

### Step 3: Deploy the Frontend (Vercel — Free)
1. Go to [Vercel](https://vercel.com) → **Add New → Project** and import the **same GitHub repository**.
2. Leave the default Next.js build settings (`vercel.json` is already configured).
3. Add **Environment Variable** on Vercel:
   - `NEXT_PUBLIC_API_URL` = `https://musicapi-xxxx.onrender.com` *(your exact Render URL, no trailing slash)*
   - **You do NOT need `DATABASE_URL` on Vercel.**
4. Click **Deploy**.
   - Vercel serves `/` and all `/static/*` CSS/JS/assets from its global CDN.
   - `src/app/api/ui/route.ts` automatically injects a small client bridge routing all `/api/*` requests (`fetch`, HLS radio `XHR`, `<audio>`/`<video>` streams, and MP3 downloads) directly to your Render backend so downloads and Render cold starts bypass Vercel serverless timeouts.
5. *(Recommended)* Go back to **Render → Environment**, set `CORS_ORIGIN` to your exact Vercel URL (`https://your-project.vercel.app`, comma-separated if adding a custom domain), and redeploy.

---

## Environment Variables Reference

| Variable | Where to set | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | Render (API) | **Yes** | — | PostgreSQL connection URL (Neon, Railway, Supabase, or local) |
| `CORS_ORIGIN` | Render (API) | No | `*` | Allowed Vercel origin(s), comma-separated (e.g. `https://your-app.vercel.app`) |
| `NODE_ENV` | Render (API) | No | `production` | Node runtime environment |
| `NEXT_PUBLIC_API_URL` | Vercel (Frontend) | **Yes** *(split deploy)* | *(unset)* | Render backend base URL, no trailing slash. Leave unset on Render or single-host deploys |
| `SPOTIFY_CLIENT_ID` | Render (API) | No | — | Optional Web API fallback (Spotify search already works keyless) |
| `SPOTIFY_CLIENT_SECRET` | Render (API) | No | — | Paired with `SPOTIFY_CLIENT_ID` |
| `SPOTIFY_FULL_AUDIO` | Render (API) | No | `1` | Set to `0` to disable `/api/spotify/full-audio/<id>` |
| `LIRIQO_CLIENT_ID` | Render (API) | No | `musicapi-render-1` | Client ID sent to LiriQo synced lyrics API |
| `SOUNDCLOUD_CLIENT_ID` | Render (API) | No | *(auto-scraped)* | Override SoundCloud `client_id` if host IP is rate-limited |
| `YTDLP_BIN` | Render (API) | No | `yt-dlp` | Binary path for custom Video player (`/api/video/*`) |
| `SPOTDL_BIN` | Render (API) | No | `spotdl` | Optional binary path for Spotify full-audio matching |
| `YTDLP_COOKIES_B64` | Render (API) | Recommended *(for Western tracks + Video)* | — | Base64-encoded Netscape YouTube `cookies.txt` so `yt-dlp` bypasses Render IP bot checks |
| `YTDLP_PROXY` | Render (API) | No | — | Optional HTTP/SOCKS5 residential proxy URL for `yt-dlp` |
| `YTDLP_NO_CHECK_CERT` | Render (API) | No | — | Set to `1` to bypass TLS checks in `yt-dlp` |
| `CF_CLEARANCE_URL` | Render (API) | No | — | Optional self-hosted Cloudflare clearance proxy base URL |
| `CF_CLEARANCE_AUTH_TOKEN` | Render (API) | No | — | Auth token for `CF_CLEARANCE_URL` |
| `COLLECTOR_URL` / `STATS_KEY` | Render (API) | No | — | Optional external telemetry webhook forwarding |

---

## Single-Host Options (Alternative)

- **Render + Neon only:** Skip Step 3 above and open your Render URL directly — it already serves both UI and API.
- **Railway:** Create a project from this repo (`Dockerfile`), add **PostgreSQL**, set `DATABASE_URL=${{Postgres.DATABASE_URL}}`, and set health check to `/api/health`.
- **Docker / VPS:**
  ```bash
  docker build -t musicapi .
  docker run -d --name musicapi -p 3000:3000 \
    -e DATABASE_URL="postgresql://user:pass@host:5432/dbname?sslmode=require" \
    musicapi
  ```

## Legacy Python / Flask Files

The original Flask manifests are preserved as `Dockerfile.python`, `render.python.yaml`, and `vercel.python.json`, with the original static asset minifier manifests at `scripts/musicapi-assets.package.json` and `scripts/musicapi-assets.package-lock.json`.
