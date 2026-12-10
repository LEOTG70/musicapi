import { NextResponse } from "next/server";
import { createPlaylist, ensureSeedPlaylists, listPlaylists } from "@/lib/library";
import { apiError, badRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeedPlaylists();
    return NextResponse.json({ playlists: await listPlaylists() });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { name?: string; description?: string; cover?: string };
    if (!body.name || !body.name.trim()) return badRequest("Give your playlist a name.");
    const playlist = await createPlaylist({
      name: body.name,
      description: body.description,
      cover: body.cover,
    });
    return NextResponse.json({ playlist }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
