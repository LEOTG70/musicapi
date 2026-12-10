import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  let database = "unknown";
  try {
    await db.execute(sql`select 1`);
    database = "up";
  } catch {
    database = "down";
  }
  return NextResponse.json({
    ok: true,
    app: "MusicAPI",
    version: "3.6.0-next",
    database,
    timestamp: new Date().toISOString(),
  });
}
