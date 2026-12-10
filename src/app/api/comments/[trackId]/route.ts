import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { trackComments } from "@/db/schema";
import { handleCorsPreflight, withCors } from "@/lib/musicapi/cors";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  const origin = req.headers.get("origin");
  try {
    const { trackId } = await context.params;
    const tid = decodeURIComponent(trackId || "").trim();
    if (!tid) {
      return withCors(Response.json({ error: "trackId is required" }, { status: 400 }), origin);
    }

    const rows = await db
      .select()
      .from(trackComments)
      .where(eq(trackComments.trackId, tid))
      .orderBy(asc(trackComments.createdAt));

    return withCors(
      Response.json({
        trackId: tid,
        comments: rows.map((r) => ({
          id: r.id,
          author: r.author,
          text: r.text,
          likes: r.likes,
          parentId: r.parentId,
          ts: r.createdAt.getTime(),
        })),
      }),
      origin
    );
  } catch (err) {
    return withCors(
      Response.json(
        { error: err instanceof Error ? err.message : "Database error" },
        { status: 500 }
      ),
      origin
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  const origin = req.headers.get("origin");
  try {
    const { trackId } = await context.params;
    const tid = decodeURIComponent(trackId || "").trim();
    if (!tid) {
      return withCors(Response.json({ error: "trackId is required" }, { status: 400 }), origin);
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const text = String(body?.text ?? "").trim();
    if (!text) {
      return withCors(
        Response.json({ error: "Comment text is required" }, { status: 400 }),
        origin
      );
    }
    if (text.length > 1000) {
      return withCors(
        Response.json({ error: "Comment too long (max 1000 chars)" }, { status: 400 }),
        origin
      );
    }
    const author = String(body?.author ?? "You").trim().slice(0, 60) || "You";
    const parentId = body?.parentId ? String(body.parentId).trim().slice(0, 80) : null;
    const id = String(body?.id ?? `c_${crypto.randomUUID()}`).slice(0, 80);

    const [inserted] = await db
      .insert(trackComments)
      .values({ id, trackId: tid, author, text, parentId, likes: 0 })
      .returning();

    return withCors(
      Response.json(
        {
          id: inserted.id,
          author: inserted.author,
          text: inserted.text,
          likes: inserted.likes,
          parentId: inserted.parentId,
          ts: inserted.createdAt.getTime(),
        },
        { status: 201 }
      ),
      origin
    );
  } catch (err) {
    return withCors(
      Response.json(
        { error: err instanceof Error ? err.message : "Database error" },
        { status: 500 }
      ),
      origin
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  const origin = req.headers.get("origin");
  try {
    const { trackId } = await context.params;
    const tid = decodeURIComponent(trackId || "").trim();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const id = String(body?.id ?? "").trim();
    const delta = body?.delta === -1 ? -1 : 1;
    if (!tid || !id) {
      return withCors(
        Response.json({ error: "trackId and id are required" }, { status: 400 }),
        origin
      );
    }
    const [updated] = await db
      .update(trackComments)
      .set({ likes: sql`GREATEST(0, ${trackComments.likes} + ${delta})` })
      .where(eq(trackComments.id, id))
      .returning();
    if (!updated) {
      return withCors(Response.json({ error: "Comment not found" }, { status: 404 }), origin);
    }
    return withCors(Response.json({ id: updated.id, likes: updated.likes }), origin);
  } catch (err) {
    return withCors(
      Response.json(
        { error: err instanceof Error ? err.message : "Database error" },
        { status: 500 }
      ),
      origin
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  const origin = req.headers.get("origin");
  try {
    const { trackId } = await context.params;
    const id = req.nextUrl.searchParams.get("id")?.trim() || "";
    if (!trackId || !id) {
      return withCors(
        Response.json({ error: "trackId and id are required" }, { status: 400 }),
        origin
      );
    }
    await db.delete(trackComments).where(eq(trackComments.id, id));
    return withCors(Response.json({ ok: true, id }), origin);
  } catch (err) {
    return withCors(
      Response.json(
        { error: err instanceof Error ? err.message : "Database error" },
        { status: 500 }
      ),
      origin
    );
  }
}
