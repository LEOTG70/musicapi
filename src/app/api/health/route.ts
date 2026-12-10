import { db } from "@/db";
import { sql } from "drizzle-orm";
import { gaanaAvailable } from "@/lib/musicapi/gaana";
import { resolverAvailable } from "@/lib/musicapi/resolver";
import { spotifyAvailable } from "@/lib/musicapi/spotify";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbOk = false;
  try {
    await db.execute(sql`select 1`);
    dbOk = true;
  } catch {
    dbOk = false;
  }
  if (!dbOk) {
    return Response.json(
      { ok: false, app: "MusicAPI", version: "3.6.0", db: false },
      { status: 500 }
    );
  }
  return Response.json({
    ok: true,
    app: "MusicAPI",
    version: "3.6.0",
    db: true,
    spotify: spotifyAvailable(),
    gaana: gaanaAvailable(),
    apple: resolverAvailable(),
    soundcloud: resolverAvailable(),
  });
}
