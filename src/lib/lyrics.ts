import type { LyricsPayload } from "@/lib/types";

type Unknown = Record<string, unknown>;

function obj(value: unknown): Unknown {
  return value !== null && typeof value === "object" ? (value as Unknown) : {};
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseSynced(raw: string): { time: number; text: string }[] {
  const lines: { time: number; text: string }[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!match) continue;
    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    const text = match[3].trim();
    if (!text) continue;
    lines.push({ time: minutes * 60 + seconds, text });
  }
  return lines;
}

async function fetchLrclib(path: string): Promise<unknown> {
  try {
    const res = await fetch(`https://lrclib.net/api/${path}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "MusicAPI/Next 1.0 (https://github.com/raihan-rifat07/MusicAPI)",
      },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function toPayload(record: unknown, source: string): LyricsPayload | null {
  const item = obj(record);
  const plain = str(item.plainLyrics);
  const syncedRaw = str(item.syncedLyrics);
  const synced = parseSynced(syncedRaw);
  if (!plain && synced.length === 0) return null;
  return {
    found: true,
    plain: plain || synced.map((line) => line.text).join("\n"),
    synced,
    source,
    instrumental: item.instrumental === true,
  };
}

export async function getLyrics(input: {
  artist: string;
  title: string;
  album?: string;
  duration?: number;
}): Promise<LyricsPayload> {
  const artist = input.artist.split(",")[0]?.trim() ?? "";
  const title = input.title.trim();
  const empty: LyricsPayload = { found: false, plain: "", synced: [], source: "", instrumental: false };
  if (!artist || !title) return empty;

  const params = new URLSearchParams({ artist_name: artist, track_name: title });
  if (input.album) params.set("album_name", input.album);
  if (input.duration) params.set("duration", String(Math.round(input.duration)));

  const direct = await fetchLrclib(`get?${params.toString()}`);
  const directPayload = toPayload(direct, "LRCLib");
  if (directPayload) return directPayload;

  const searchParams = new URLSearchParams({ q: `${artist} ${title}` });
  const results = await fetchLrclib(`search?${searchParams.toString()}`);
  if (Array.isArray(results)) {
    for (const record of results.slice(0, 5)) {
      const payload = toPayload(record, "LRCLib search");
      if (payload) return payload;
    }
  }
  return empty;
}
