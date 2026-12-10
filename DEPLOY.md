# Deployment — Option A: Vercel + Neon Postgres

The recommended production setup for MusicAPI. Total cost on free tiers: **$0**. Expected setup time: ~10 minutes.

```
Browser ──► Vercel (Next.js, region bom1) ──► Neon Postgres (ap-southeast-1)
                    │
                    ├─► JioSaavn catalog API   (metadata + 320kbps AAC URLs)
                    └─► lrclib.net             (synced lyrics)
Browser ──► *.saavncdn.com (audio streams directly, no server bandwidth)
```

---

## 1. Create the database (Neon)

1. Sign up at <https://neon.tech> and create a project.
2. Pick region **AWS ap-southeast-1 (Singapore)** — closest to the catalog and to most listeners.
3. Copy the **pooled** connection string (the one containing `-pooler`):

   ```
   postgresql://USER:PASSWORD@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```

> Supabase works identically: use the **Connection Pooling** string (port 6543) with
> `?pgbouncer=true&sslmode=require`. Supabase's Mumbai region (`ap-south-1`) is a good alternative.

## 2. Apply the schema

Run once from your machine (creates `playlists`, `playlist_tracks`, `favorites`, `history`, `comments`):

```bash
DATABASE_URL="postgresql://…-pooler…?sslmode=require" npx drizzle-kit push
```

Or use the **Push database schema** GitHub Action (`.github/workflows/db-schema.yml`): add a repository secret
`DATABASE_URL`, then run the workflow from the Actions tab and type `push`.

## 3. Deploy the app (Vercel)

1. Push this repository to GitHub.
2. On <https://vercel.com/new>, import the repo. `vercel.json` already sets the framework, region (`bom1`),
   security headers and a 30s max duration for API routes — accept the detected settings.
3. Add environment variables for **Production, Preview and Development**:

   | Key | Value | Required |
   | --- | --- | --- |
   | `DATABASE_URL` | Neon **pooled** connection string (`?sslmode=require`) | yes |
   | `JIOSAAVN_API_BASE` | `https://jiosaavn-api-privatecvc2.vercel.app` | no |
   | `PGPOOL_MAX` | `5` (raise to 10–20 only on a long-lived server) | no |

4. Deploy.

## 4. Verify

```bash
curl https://YOUR-DOMAIN/api/health
# {"ok":true,"app":"MusicAPI","version":"3.6.0-next","database":"up", …}
```

Then open `/library` — on an empty database it seeds three starter playlists from the live catalog.

---

## Why this option

| Requirement | How it is met |
| --- | --- |
| Next.js App Router + API routes | Vercel runs the Node runtime used by every `route.ts` (`force-dynamic` everywhere). |
| Postgres for playlists, likes, history, comments | Neon pooled Postgres; `pg` pool capped at `PGPOOL_MAX` so serverless instances stay under the connection limit. |
| Audio streaming | Browser plays `aac.saavncdn.com` directly — no egress cost on Vercel and no upload limits. |
| Cold-start tolerance | Discover responses are cached for 15 min server-side; the client renders skeletons, so a cold function is invisible. |
| Regional latency | Vercel `bom1` (Mumbai) keeps catalog/lyrics round-trips short. |

## Alternatives

- **Railway or Render (single project)** — app + Postgres in one dashboard, no cold starts. Set `PGPOOL_MAX=10`.
  Use the included `vercel.json` only on Vercel; elsewhere run `npm run build` then `npm run start -p 3000`.
- **Docker / VPS** — `node:22-alpine`, `npm ci && npm run build`, run `npx drizzle-kit push` as an init job, expose
  port 3000 behind a TLS proxy, healthcheck `/api/health`.

## Operational notes

- **No cron or worker required.** Schema changes only happen when you run `drizzle-kit push`.
- **No API keys.** The catalog and lyric endpoints are public and read-only.
- **Backups** — Neon keeps 24h point-in-time history on the free tier; upgrade for longer retention.
- **Scaling** — all queries are single-row or grouped counts over small tables; the free tier is far beyond enough.
- **Rotating secrets** — never commit `.env`; it is gitignored. Use `.env.example` as the template.
