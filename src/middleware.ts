import { NextResponse, type NextRequest } from "next/server";

/**
 * CORS for the split deployment (API on Render, UI on Vercel).
 *
 * ALLOWED_ORIGINS is a comma-separated allow-list, e.g.
 *   ALLOWED_ORIGINS=https://musicapi.vercel.app,https://musicapi-git-main.vercel.app
 * Unset or "*" allows any origin, which is safe here because the API exposes no
 * cookies, sessions or credentials — every request is public and idempotent.
 */
const CONFIGURED = (process.env.ALLOWED_ORIGINS ?? "*")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

function resolveOrigin(requestOrigin: string | null): string {
  if (CONFIGURED.includes("*")) return requestOrigin ?? "*";
  if (requestOrigin && CONFIGURED.includes(requestOrigin)) return requestOrigin;
  return CONFIGURED[0] ?? "*";
}

export function middleware(request: NextRequest) {
  const origin = resolveOrigin(request.headers.get("origin"));
  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization");
  headers.set("Access-Control-Max-Age", "86400");

  if (request.method === "OPTIONS") {
    return new NextResponse(null, { status: 204, headers });
  }

  const response = NextResponse.next();
  headers.forEach((value, key) => response.headers.set(key, value));
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
