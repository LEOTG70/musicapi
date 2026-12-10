import { NextResponse } from "next/server";
import { clearHistory, listHistory, recordPlay } from "@/lib/library";
import { apiError, badRequest } from "@/lib/api";
import type { TrackInput } from "@/lib/library";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limit = Number(new URL(request.url).searchParams.get("limit") ?? 50);
  try {
    return NextResponse.json({
      tracks: await listHistory(Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 200) : 50),
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as TrackInput & { track?: TrackInput };
    const payload = body.track ?? body;
    if (!payload?.title) return badRequest("A track title is required.");
    await recordPlay(payload);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE() {
  try {
    await clearHistory();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
