import { fetchWithTimeout, sleep, TtlCache } from "./cache";

const APP_VERSION = "3.6.0";
const LIRIQO_BASE = "https://api.liriqo-alfarrizi.my.id/v1";
const USER_AGENT = `MusicAPI/${APP_VERSION}`;
const DEFAULT_CLIENT_ID = "musicapi-render-1";
const REQUEST_TIMEOUT_MS = 12000;

const PROVIDER_NAMES: Record<string, string> = {
  apple_music_liriqo: "Apple Music",
  unison_community: "Unison",
  netease: "NetEase",
  petitlyrics: "PetitLyrics",
  kugou_legato: "KuGou",
  kuwo: "Kuwo",
  migu: "Migu",
  qq_portato: "QQ Music",
  lrclib: "LRCLib",
  ytm_line: "YouTube Music",
};

type AnyRec = Record<string, any>;

const MISS = Symbol("MISS");
const cache = new TtlCache<AnyRec | typeof MISS>(180, 200);

function liriqoHeaders(): Record<string, string> {
  return {
    "User-Agent": USER_AGENT,
    "X-Client-ID": process.env.LIRIQO_CLIENT_ID || DEFAULT_CLIENT_ID,
  };
}

function normLiriqoTrack(track: AnyRec | null | undefined): AnyRec | null {
  if (!track || typeof track !== "object") return null;
  const timed = Array.isArray(track.timed) ? track.timed : [];
  const synced: AnyRec[] = [];
  for (const line of timed) {
    const text = String(line?.text || "").trim();
    if (!text) continue;
    const item: AnyRec = {
      t: Math.round(((Number(line.start) || 0) / 1000) * 100) / 100,
      text,
    };
    const words = Array.isArray(line.words) ? line.words : [];
    const normWords: AnyRec[] = [];
    for (const w of words) {
      const wt = String(w?.text ?? "");
      if (wt === "") continue;
      normWords.push({
        text: wt,
        t0: Math.round(((Number(w.start) || 0) / 1000) * 100) / 100,
        t1: Math.round(((Number(w.end) || 0) / 1000) * 100) / 100,
      });
    }
    if (normWords.length > 0) item.words = normWords;
    synced.push(item);
  }
  const plain = String(track.plain || "").trim();
  if (synced.length === 0 && !plain) return null;
  const providerId = String(track.provider || "");
  return {
    success: true,
    synced,
    plain,
    provider: PROVIDER_NAMES[providerId] || providerId || "LiriQo",
    provider_id: providerId,
    upstream: String(track.upstreamProvider || track.lyricsSource || ""),
    syncLevel: String(track.syncLevel || (synced.length > 0 ? "line" : "plain")),
    tier: String(track.tier || ""),
    source: "liriqo",
  };
}

export async function getLiriqoLyrics(opts: {
  title: string;
  artist: string;
  duration?: number | null;
  isrc?: string | null;
  youtubeId?: string | null;
  spotifyUrl?: string | null;
}): Promise<AnyRec | null> {
  const title = (opts.title || "").trim();
  const artist = (opts.artist || "").trim();
  if (!title || !artist) return null;

  const key = JSON.stringify([
    "lq",
    title.toLowerCase(),
    artist.toLowerCase(),
    opts.duration ?? null,
    opts.isrc ?? null,
    opts.youtubeId ?? null,
    opts.spotifyUrl ?? null,
  ]);
  const hit = cache.get(key);
  if (hit !== undefined) return hit === MISS ? null : hit;

  const params: Record<string, string | number> = { title, artist };
  if (opts.duration && Number.isFinite(opts.duration)) params.duration = Math.trunc(opts.duration);
  if (opts.isrc) params.isrc = opts.isrc;
  if (opts.youtubeId) params.v = opts.youtubeId;
  if (opts.spotifyUrl) params.url = opts.spotifyUrl;

  let data: AnyRec | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let r: Response;
    try {
      r = await fetchWithTimeout(`${LIRIQO_BASE}/lyrics`, {
        params,
        headers: liriqoHeaders(),
        timeoutMs: REQUEST_TIMEOUT_MS,
      });
    } catch {
      break;
    }
    if (r.status === 429) {
      const retryRaw = Number.parseFloat(r.headers.get("Retry-After") || "3");
      const waitSec = Math.min(Math.max(Number.isFinite(retryRaw) ? retryRaw : 3, 1), 6);
      if (attempt < 1) {
        await sleep(waitSec * 1000);
        continue;
      }
      break;
    }
    if (r.status >= 500 && r.status <= 504) {
      if (attempt < 1) {
        await sleep(1200);
        continue;
      }
      break;
    }
    if (r.status !== 200) break;
    try {
      data = (await r.json()) as AnyRec;
    } catch {
      data = null;
    }
    break;
  }

  if (!data || data.error) {
    cache.set(key, MISS);
    return null;
  }
  const result = normLiriqoTrack(data.primary);
  cache.set(key, result ?? MISS);
  return result;
}

function cleanQueryPart(s: string): string {
  const cleaned = s
    .replace(/\(feat\..*?\)/gi, "")
    .replace(/\[.*?\]/g, "")
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || s;
}

export async function getLyricsWithFallback(opts: {
  title: string;
  artist: string;
  duration?: number | null;
  isrc?: string | null;
  youtubeId?: string | null;
  spotifyUrl?: string | null;
}): Promise<AnyRec | null> {
  const cleanArtist = cleanQueryPart(opts.artist);
  const cleanTitle = cleanQueryPart(opts.title);

  // 1. LiriQo primary
  try {
    const hit = await getLiriqoLyrics({
      ...opts,
      title: cleanTitle,
      artist: cleanArtist,
    });
    if (hit) return hit;
  } catch {
    // fall back to LRCLib
  }

  // 2. LRCLib fallback
  try {
    const r = await fetchWithTimeout("https://lrclib.net/api/search", {
      params: { track_name: cleanTitle, artist_name: cleanArtist },
      headers: { "User-Agent": USER_AGENT },
      timeoutMs: 8000,
    });
    if (r.status === 200) {
      const list = (await r.json()) as AnyRec[];
      for (const res of Array.isArray(list) ? list : []) {
        const syncedRaw = String(res?.syncedLyrics || "");
        const plain = String(res?.plainLyrics || "");
        if (syncedRaw) {
          const lines: Array<{ t: number; text: string }> = [];
          for (const line of syncedRaw.split("\n")) {
            const m = /^\[(\d+):(\d+(?:\.\d+)?)\](.*)/.exec(line);
            if (m) {
              const t = Number.parseInt(m[1], 10) * 60 + Number.parseFloat(m[2]);
              lines.push({ t: Math.round(t * 100) / 100, text: m[3].trim() });
            }
          }
          if (lines.length > 0) {
            return {
              success: true,
              synced: lines,
              plain,
              provider: "LRCLib",
              syncLevel: "line",
              source: "lrclib",
            };
          }
        }
        if (plain) {
          return {
            success: true,
            synced: [],
            plain,
            provider: "LRCLib",
            syncLevel: "plain",
            source: "lrclib",
          };
        }
      }
    }
  } catch {
    // not found
  }
  return null;
}
