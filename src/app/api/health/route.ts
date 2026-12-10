import { db } from "@/db";
import { sql } from "drizzle-orm";
import { handleCorsPreflight, withCors } from "@/lib/musicapi/cors";
import { gaanaAvailable } from "@/lib/musicapi/gaana";
import { resolverAvailable } from "@/lib/musicapi/resolver";
import { spotifyAvailable } from "@/lib/musicapi/spotify";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  const apiBackend = (process.env.NEXT_PUBLIC_API_URL || process.env.API_BACKEND_URL || "")
    .trim()
    .replace(/\/+$/, "");

  if (!process.env.DATABASE_URL && apiBackend) {
    return withCors(
      Response.json({
        ok: true,
        app: "MusicAPI",
        version: "3.6.0",
        mode: "frontend",
        apiBackend,
      }),
      origin
    );
  }

  let dbOk = false;
  if (process.env.DATABASE_URL) {
    try {
      await db.execute(sql`select 1`);
      dbOk = true;
    } catch {
      dbOk = false;
    }
  }
  if (!dbOk) {
    return withCors(
      Response.json(
        { ok: false, app: "MusicAPI", version: "3.6.0", db: false },
        { status: 500 }
      ),
      origin
    );
  }
  return withCors(
    Response.json({
      ok: true,
      app: "MusicAPI",
      version: "3.6.0",
      db: true,
      spotify: spotifyAvailable(),
      gaana: gaanaAvailable(),
      apple: resolverAvailable(),
      soundcloud: resolverAvailable(),
    }),
    origin
  );
}
