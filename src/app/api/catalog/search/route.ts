import { NextResponse } from "next/server";
import { searchAll, searchAlbums, searchArtists, searchSongs, searchPlaylists } from "@/lib/catalog";
import { apiError, badRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = (params.get("q") ?? "").trim();
  const type = (params.get("type") ?? "all").toLowerCase();
  if (!query) return badRequest("A search query is required.");

  try {
    if (type === "songs") return NextResponse.json({ songs: await searchSongs(query) });
    if (type === "albums") return NextResponse.json({ albums: await searchAlbums(query) });
    if (type === "artists") return NextResponse.json({ artists: await searchArtists(query) });
    if (type === "playlists") return NextResponse.json({ playlists: await searchPlaylists(query) });
    return NextResponse.json(await searchAll(query), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
