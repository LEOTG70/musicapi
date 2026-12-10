import { NextResponse } from "next/server";
import { deletePlaylist, getPlaylistDetail, renamePlaylist } from "@/lib/library";
import { apiError, notFound } from "@/lib/api";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(_request: Request, { params }: Context) {
  const { id: raw } = await params;
  const id = parseId(raw);
  if (!id) return notFound("Playlist not found.");
  try {
    const detail = await getPlaylistDetail(id);
    if (!detail) return notFound("Playlist not found.");
    return NextResponse.json(detail);
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const { id: raw } = await params;
  const id = parseId(raw);
  if (!id) return notFound("Playlist not found.");
  try {
    const body = (await request.json()) as { name?: string; description?: string };
    const updated = await renamePlaylist(id, body);
    if (!updated) return notFound("Playlist not found.");
    return NextResponse.json({ playlist: updated });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id: raw } = await params;
  const id = parseId(raw);
  if (!id) return notFound("Playlist not found.");
  try {
    const deleted = await deletePlaylist(id);
    if (!deleted) return notFound("Playlist not found.");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
