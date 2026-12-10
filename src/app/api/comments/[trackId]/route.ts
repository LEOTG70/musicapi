import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { trackComments } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  try {
    const { trackId } = await context.params;
    const tid = decodeURIComponent(trackId || "").trim();
    if (!tid) return Response.json({ error: "trackId is required" }, { status: 400 });

    const rows = await db
      .select()
      .from(trackComments)
      .where(eq(trackComments.trackId, tid))
      .orderBy(asc(trackComments.createdAt));

    return Response.json({
      trackId: tid,
      comments: rows.map((r) => ({
        id: r.id,
        author: r.author,
        text: r.text,
        likes: r.likes,
        parentId: r.parentId,
        ts: r.createdAt.getTime(),
      })),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  try {
    const { trackId } = await context.params;
    const tid = decodeURIComponent(trackId || "").trim();
    if (!tid) return Response.json({ error: "trackId is required" }, { status: 400 });

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const text = String(body?.text ?? "").trim();
    if (!text) return Response.json({ error: "Comment text is required" }, { status: 400 });
    if (text.length > 1000) {
      return Response.json({ error: "Comment too long (max 1000 chars)" }, { status: 400 });
    }
    const author = String(body?.author ?? "You").trim().slice(0, 60) || "You";
    const parentId = body?.parentId ? String(body.parentId).trim().slice(0, 80) : null;
    const id = String(body?.id ?? `c_${crypto.randomUUID()}`).slice(0, 80);

    const [inserted] = await db
      .insert(trackComments)
      .values({ id, trackId: tid, author, text, parentId, likes: 0 })
      .returning();

    return Response.json(
      {
        id: inserted.id,
        author: inserted.author,
        text: inserted.text,
        likes: inserted.likes,
        parentId: inserted.parentId,
        ts: inserted.createdAt.getTime(),
      },
      { status: 201 }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  try {
    const { trackId } = await context.params;
    const tid = decodeURIComponent(trackId || "").trim();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const id = String(body?.id ?? "").trim();
    const delta = body?.delta === -1 ? -1 : 1;
    if (!tid || !id) {
      return Response.json({ error: "trackId and id are required" }, { status: 400 });
    }
    const [updated] = await db
      .update(trackComments)
      .set({ likes: sql`GREATEST(0, ${trackComments.likes} + ${delta})` })
      .where(eq(trackComments.id, id))
      .returning();
    if (!updated) return Response.json({ error: "Comment not found" }, { status: 404 });
    return Response.json({ id: updated.id, likes: updated.likes });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ trackId: string }> }
) {
  try {
    const { trackId } = await context.params;
    const id = req.nextUrl.searchParams.get("id")?.trim() || "";
    if (!trackId || !id) {
      return Response.json({ error: "trackId and id are required" }, { status: 400 });
    }
    await db.delete(trackComments).where(eq(trackComments.id, id));
    return Response.json({ ok: true, id });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}
