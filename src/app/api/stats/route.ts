import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiRequestLogs, trackComments } from "@/db/schema";
import { handleCorsPreflight, withCors } from "@/lib/musicapi/cors";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  try {
    const [totals] = await db
      .select({
        totalRequests: sql<number>`count(*)::int`,
        avgMs: sql<number>`coalesce(round(avg(${apiRequestLogs.durationMs})), 0)::int`,
      })
      .from(apiRequestLogs);

    const [commentTotals] = await db
      .select({ totalComments: sql<number>`count(*)::int` })
      .from(trackComments);

    const recent = await db
      .select({
        id: apiRequestLogs.id,
        endpoint: apiRequestLogs.endpoint,
        method: apiRequestLogs.method,
        path: apiRequestLogs.path,
        status: apiRequestLogs.status,
        durationMs: apiRequestLogs.durationMs,
        createdAt: apiRequestLogs.createdAt,
      })
      .from(apiRequestLogs)
      .orderBy(desc(apiRequestLogs.createdAt))
      .limit(20);

    return withCors(
      Response.json({
        app: "MusicAPI",
        version: "3.6.0",
        totalRequests: totals?.totalRequests ?? 0,
        avgDurationMs: totals?.avgMs ?? 0,
        totalComments: commentTotals?.totalComments ?? 0,
        recent,
      }),
      origin
    );
  } catch (err) {
    return withCors(
      Response.json(
        { error: err instanceof Error ? err.message : "Stats unavailable" },
        { status: 500 }
      ),
      origin
    );
  }
}
