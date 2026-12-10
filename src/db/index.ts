import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & {
  __musicApiPool?: Pool;
};

const requestedMax = Number(process.env.PGPOOL_MAX ?? 5);
const max = Number.isFinite(requestedMax) && requestedMax > 0 ? Math.min(Math.floor(requestedMax), 20) : 5;

/**
 * One pooled client per server instance. `max` stays small so the app also behaves
 * on serverless hosts, where each function instance opens its own pool — pair it with
 * a pooled connection string (Neon pooler / Supabase pgbouncer) and raise PGPOOL_MAX
 * only on a long-lived server (Railway, Render, Docker, VPS).
 */
export const pool =
  globalForDb.__musicApiPool ??
  new Pool({
    connectionString: databaseUrl,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });

globalForDb.__musicApiPool = pool;

export const db = drizzle(pool);
