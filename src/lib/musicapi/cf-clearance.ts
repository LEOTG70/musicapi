import { buildUrl, fetchWithTimeout, type FetchOptions } from "./cache";

const ENDPOINT = "/cf-clearance-scraper";
const CF_STATUSES = new Set([403, 503]);

interface CfSession {
  cookies: Record<string, string>;
  headers: Record<string, string>;
  token: string;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function baseUrl(): string {
  return (process.env.CF_CLEARANCE_URL || "").trim().replace(/\/+$/, "");
}

export function cfEnabled(): boolean {
  return Boolean(baseUrl());
}

function timeoutMs(): number {
  return envInt("CF_CLEARANCE_TIMEOUT_MS", 45000);
}

function ttlMs(): number {
  return envInt("CF_CLEARANCE_TTL_MS", 900000);
}

function originOf(url: string): string {
  try {
    return new URL(url).origin.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

function parseCookies(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (typeof raw === "string") {
    for (const part of raw.split(";")) {
      const idx = part.indexOf("=");
      if (idx > 0) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) out[k] = v;
      }
    }
    return out;
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") {
        Object.assign(out, parseCookies(item));
      } else if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (rec.name) out[String(rec.name)] = String(rec.value ?? "");
      }
    }
    return out;
  }
  if (typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (k) out[k] = String(v ?? "");
    }
  }
  return out;
}

function parseSession(payload: unknown): CfSession | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  for (const key of ["code", "status"]) {
    const val = p[key];
    if (val !== undefined && val !== null && val !== 200 && val !== "200") {
      return null;
    }
  }
  const data =
    p.data && typeof p.data === "object" ? (p.data as Record<string, unknown>) : p;
  const cookies = parseCookies(data.cookies ?? p.cookies);
  const rawHeaders =
    data.headers && typeof data.headers === "object"
      ? (data.headers as Record<string, unknown>)
      : p.headers && typeof p.headers === "object"
        ? (p.headers as Record<string, unknown>)
        : {};
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v !== undefined && v !== null) headers[k] = String(v);
  }
  const token = String(
    data.token ?? data.turnstileToken ?? p.token ?? p.turnstileToken ?? ""
  );
  if (!Object.keys(cookies).length && !Object.keys(headers).length && !token) {
    return null;
  }
  return { cookies, headers, token };
}

const sessions = new Map<string, { at: number; session: CfSession }>();
const inflight = new Map<string, Promise<CfSession | null>>();

async function mintSession(base: string, url: string): Promise<CfSession | null> {
  const body: Record<string, string> = { url, mode: "waf-session" };
  const token = (process.env.CF_CLEARANCE_AUTH_TOKEN || "").trim();
  if (token) body.authToken = token;
  try {
    const r = await fetchWithTimeout(base + ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      timeoutMs: timeoutMs(),
    });
    if (r.status !== 200) return null;
    const json = await r.json();
    return parseSession(json);
  } catch {
    return null;
  }
}

export async function getCfSession(
  url: string,
  forceRefresh = false
): Promise<CfSession | null> {
  const base = baseUrl();
  if (!base) return null;
  const origin = originOf(url);
  const hit = sessions.get(origin);
  if (hit && !forceRefresh && Date.now() - hit.at < ttlMs()) {
    return hit.session;
  }
  const existing = inflight.get(origin);
  if (existing) return existing;

  const task = mintSession(base, url).finally(() => {
    inflight.delete(origin);
  });
  inflight.set(origin, task);
  const session = await task;
  if (session) {
    sessions.set(origin, { at: Date.now(), session });
  }
  return session;
}

export function clearCfSession(url?: string): void {
  if (!url) sessions.clear();
  else sessions.delete(originOf(url));
}

export async function cfGet(
  url: string,
  options: FetchOptions = {}
): Promise<Response> {
  const target = buildUrl(url, options.params);
  const first = await fetchWithTimeout(target, { ...options, params: undefined });
  if (!cfEnabled() || !CF_STATUSES.has(first.status)) {
    return first;
  }
  const session = await getCfSession(target);
  if (!session) return first;

  const merged = new Headers(options.headers);
  for (const [k, v] of Object.entries(session.headers)) {
    merged.set(k, v);
  }
  const cookieHeader = Object.entries(session.cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  if (cookieHeader) {
    const existing = merged.get("cookie");
    merged.set("cookie", existing ? `${existing}; ${cookieHeader}` : cookieHeader);
  }
  try {
    return await fetchWithTimeout(target, {
      ...options,
      params: undefined,
      headers: merged,
    });
  } catch {
    return first;
  }
}
