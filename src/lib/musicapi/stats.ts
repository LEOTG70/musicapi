import { db } from "@/db";
import { apiRequestLogs } from "@/db/schema";

const SENSITIVE = /key|token|password|authorization|api_key|secret|passwd|auth/i;

function redactQuery(searchParams: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of searchParams.entries()) {
    out[k] = SENSITIVE.test(k) ? "***" : v;
  }
  return out;
}

function redactPath(pathname: string, searchParams: URLSearchParams): string {
  if ([...searchParams.keys()].length === 0) return pathname;
  const parts: string[] = [];
  for (const [k, v] of searchParams.entries()) {
    parts.push(`${k}=${SENSITIVE.test(k) ? "***" : encodeURIComponent(v)}`);
  }
  return `${pathname}?${parts.join("&")}`;
}

export function logApiRequest(params: {
  endpoint: string;
  method: string;
  url: URL;
  status: number;
  durationMs: number;
  headers?: Headers;
}): void {
  const { endpoint, method, url, status, durationMs, headers } = params;
  const query = redactQuery(url.searchParams);
  const path = redactPath(url.pathname, url.searchParams);
  const error = status >= 400 ? `HTTP ${status}` : "";

  // Fire-and-forget PostgreSQL insert matching stats_logger.py behavior (never blocks playback)
  void db
    .insert(apiRequestLogs)
    .values({
      api: "music",
      endpoint,
      method,
      path,
      query,
      status,
      durationMs: Math.max(0, Math.round(durationMs)),
      rateLimited: status === 429,
      error,
    })
    .catch(() => {
      // Soft fail if DB is temporarily unavailable
    });

  // Optional external collector webhook forwarding (exact parity with stats_logger.py)
  const collector = (process.env.COLLECTOR_URL || "").trim().replace(/\/+$/, "");
  const statsKey = (process.env.STATS_KEY || "").trim();
  if (collector && statsKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 500);
    void fetch(`${collector}/api/event`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Stats-Key": statsKey,
      },
      body: JSON.stringify({
        api: "music",
        endpoint,
        method,
        path,
        query,
        ip: headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || "",
        ua: headers?.get("user-agent") || "",
        referer: headers?.get("referer") || "",
        origin: headers?.get("origin") || "",
        status,
        ms: Math.max(0, Math.round(durationMs)),
        rateLimited: status === 429,
        error,
        ts: new Date().toISOString(),
      }),
      signal: controller.signal,
    })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
  }
}
