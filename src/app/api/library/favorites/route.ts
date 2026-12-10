import { NextResponse } from "next/server";
import { addFavorite, listFavorites, removeFavorite } from "@/lib/library";
import { apiError, badRequest } from "@/lib/api";
import type { TrackInput } from "@/lib/library";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ tracks: await listFavorites() });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as TrackInput & { track?: TrackInput };
    const payload = body.track ?? body;
    if (!payload?.title) return badRequest("A track title is required.");
    const trackId = await addFavorite(payload);
    return NextResponse.json({ ok: true, trackId }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request) {
  const trackId = new URL(request.url).searchParams.get("trackId");
  if (!trackId) return badRequest("A trackId is required.");
  try {
    await removeFavorite(trackId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
