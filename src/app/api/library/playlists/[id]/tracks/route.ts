import { NextResponse } from "next/server";
import {
  addTrackToPlaylist,
  getPlaylistDetail,
  removeTrackFromPlaylist,
  reorderPlaylistTracks,
} from "@/lib/library";
import { apiError, badRequest, notFound } from "@/lib/api";
import type { TrackInput } from "@/lib/library";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return notFound("Playlist not found.");
  try {
    const detail = await getPlaylistDetail(id);
    if (!detail) return notFound("Playlist not found.");
    const body = (await request.json()) as TrackInput & { track?: TrackInput };
    const payload = body.track ?? body;
    if (!payload?.title) return badRequest("A track title is required.");
    const result = await addTrackToPlaylist(id, payload);
    return NextResponse.json({ ok: true, ...result }, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return notFound("Playlist not found.");
  const trackId = new URL(request.url).searchParams.get("trackId");
  if (!trackId) return badRequest("A trackId is required.");
  try {
    const removed = await removeTrackFromPlaylist(id, trackId);
    if (!removed) return notFound("Track is not in this playlist.");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request, { params }: Context) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return notFound("Playlist not found.");
  try {
    const body = (await request.json()) as { trackIds?: string[] };
    if (!Array.isArray(body.trackIds)) return badRequest("trackIds must be an array.");
    await reorderPlaylistTracks(id, body.trackIds);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
