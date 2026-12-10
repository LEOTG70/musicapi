import { NextResponse } from "next/server";
import { getLyrics } from "@/lib/lyrics";
import { apiError, badRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const artist = (params.get("artist") ?? "").trim();
  const title = (params.get("title") ?? "").trim();
  const album = (params.get("album") ?? "").trim();
  const duration = Number(params.get("duration") ?? 0);
  if (!artist || !title) return badRequest("Both the artist and the title are required.");

  try {
    const lyrics = await getLyrics({ artist, title, album, duration: duration || undefined });
    return NextResponse.json(lyrics);
  } catch (error) {
    return apiError(error);
  }
}
