import { NextResponse } from "next/server";
import { getDiscover } from "@/lib/catalog";
import { apiError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const language = new URL(request.url).searchParams.get("language") ?? "hindi,english";
  try {
    const data = await getDiscover(language);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
