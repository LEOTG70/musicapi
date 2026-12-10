import { NextResponse } from "next/server";
import { addComment, likeComment, listComments } from "@/lib/library";
import { apiError, badRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const trackId = new URL(request.url).searchParams.get("trackId");
  if (!trackId) return badRequest("A trackId is required.");
  try {
    return NextResponse.json({ comments: await listComments(trackId) });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { trackId?: string; author?: string; body?: string };
    if (!body.trackId) return badRequest("A trackId is required.");
    if (!body.body || !body.body.trim()) return badRequest("Write something before posting.");
    const created = await addComment(body.trackId, body.author ?? "Listener", body.body);
    return NextResponse.json({ comment: created }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as { id?: number };
    if (!body.id) return badRequest("A comment id is required.");
    const updated = await likeComment(body.id);
    if (!updated) return badRequest("Comment not found.");
    return NextResponse.json({ comment: updated });
  } catch (error) {
    return apiError(error);
  }
}
