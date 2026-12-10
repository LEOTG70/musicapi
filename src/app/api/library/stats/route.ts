import { NextResponse } from "next/server";
import { getListeningStats } from "@/lib/library";
import { apiError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getListeningStats());
  } catch (error) {
    return apiError(error);
  }
}
