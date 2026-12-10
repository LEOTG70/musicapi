import { NextResponse } from "next/server";
import { getPlaylist } from "@/lib/catalog";
import { apiError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return NextResponse.json(await getPlaylist(id));
  } catch (error) {
    return apiError(error);
  }
}
