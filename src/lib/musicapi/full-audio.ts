import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";
import { searchTracks as jsSearchTracks, type TrackItem } from "./music-api";
import type { QualityLink } from "./jiosaavn";

const execFileAsync = promisify(execFile);

type AnyRec = Record<string, any>;

export interface FullAudioResult {
  play_url: string;
  id: string;
  name: string;
  artist: string;
  audio_source: "jiosaavn" | "soundcloud-hls" | "soundcloud" | "youtube";
  source: "jiosaavn" | "soundcloud" | "youtube";
  downloadUrls?: QualityLink[];
}

export interface FullAudioSeed {
  title: string;
  artist: string;
  durationSec?: number;
}

const VARIANT_WORDS = [
  "karaoke",
  "instrumental",
  "slowed",
  "reverb",
  "sped up",
  "speed up",
  "nightcore",
  "8d",
  "lofi",
  "lo fi",
  "remix",
  "cover",
  "tribute",
  "piano version",
  "acoustic",
  "ringtone",
  "in the style of",
  "originally performed by",
  "originally perfomed by",
  "remake",
  "mashup",
  "acapella",
  "a capella",
  "tutorial",
  "teaser",
  "snippet",
  "type beat",
  "music box",
  "lullaby",
  "orchestral",
  "techno",
  "ambient version",
  "bootleg",
  "dj mix",
];

function stripDiacritics(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

export function normMatchTitle(s: string): string {
  return stripDiacritics(String(s || "").toLowerCase())
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(
      /\s*[-–—]\s*(from\b|remaster(ed)?|radio edit|single version|album version|original motion picture|feat\.?|ft\.?|featuring).*$/i,
      " "
    )
    .replace(/\b(feat|ft|featuring)\b\.?.*$/i, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function softPhonetic(s: string): string {
  return s
    .replace(/([a-z])\1+/g, "$1")
    .replace(/ph/g, "f")
    .replace(/z/g, "s")
    .replace(/w/g, "v");
}

export function splitArtistTokens(artist: string): string[] {
  const cleaned = stripDiacritics(String(artist || "").toLowerCase());
  const parts = cleaned
    .split(/[,&;/+]|\b(?:feat\.?|ft\.?|featuring|with|and|vs\.?)\b/i)
    .map((p) => p.replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 2);
  return [...new Set(parts)];
}

function artistCompact(s: string): string {
  return stripDiacritics(String(s || "").toLowerCase()).replace(/[^a-z0-9]/g, "");
}

function countArtistOverlap(seedArtists: string[], candArtistsRaw: string): number {
  if (seedArtists.length === 0) return 0;
  const candParts = splitArtistTokens(candArtistsRaw);
  const candFull = ` ${stripDiacritics(candArtistsRaw.toLowerCase()).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()} `;
  const candComp = artistCompact(candArtistsRaw);

  let hits = 0;
  for (const sa of seedArtists) {
    const saComp = artistCompact(sa);
    const matched =
      candParts.some((ca) => ca === sa || ca.includes(sa) || sa.includes(ca)) ||
      candFull.includes(` ${sa} `) ||
      (saComp.length >= 4 && candComp.includes(saComp));
    if (matched) {
      hits++;
      continue;
    }
    // Check surnames / primary word for multi-word names (e.g. "A.R. Rahman" -> "rahman")
    const words = sa.split(" ").filter((w) => w.length >= 4);
    if (words.length > 0 && words.every((w) => candFull.includes(` ${w} `))) {
      hits++;
    }
  }
  return hits;
}

function hasUnrequestedVariant(rawTitle: string, rawSeedTitle: string, extraText = ""): boolean {
  const cand = ` ${stripDiacritics(`${rawTitle} ${extraText}`.toLowerCase()).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()} `;
  const seed = ` ${stripDiacritics(rawSeedTitle.toLowerCase()).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()} `;
  return VARIANT_WORDS.some((w) => cand.includes(` ${w} `) && !seed.includes(` ${w} `));
}

function titleScore(seedTitle: string, candTitle: string): number {
  if (!seedTitle || !candTitle) return -1;
  if (candTitle === seedTitle) return 5;
  const softSeed = softPhonetic(seedTitle);
  const softCand = softPhonetic(candTitle);
  if (softCand === softSeed) return 4;
  if (
    candTitle.startsWith(`${seedTitle} `) ||
    seedTitle.startsWith(`${candTitle} `) ||
    softCand.startsWith(`${softSeed} `) ||
    softSeed.startsWith(`${softCand} `)
  ) {
    return 3;
  }
  return -1;
}

export async function matchJioSaavnFull(
  seed: FullAudioSeed
): Promise<FullAudioResult | null> {
  const normSeed = normMatchTitle(seed.title);
  if (!normSeed) return null;
  const seedArtists = splitArtistTokens(seed.artist);
  const firstArtist = seedArtists[0] || "";
  const secondArtist = seedArtists[1] || "";

  const queries = [
    firstArtist ? `${normSeed} ${firstArtist}` : normSeed,
    secondArtist ? `${normSeed} ${secondArtist}` : "",
    normSeed,
  ].filter((q, idx, arr) => Boolean(q) && arr.indexOf(q) === idx);

  const settled = await Promise.all(
    queries.map((q) => jsSearchTracks(q, 0, 8).catch(() => [] as TrackItem[]))
  );

  const candidates: TrackItem[] = [];
  const seen = new Set<string>();
  for (const list of settled) {
    for (const c of list) {
      if (c.id && !seen.has(c.id)) {
        seen.add(c.id);
        candidates.push(c);
      }
    }
  }

  let best: TrackItem | null = null;
  let bestScore = 6; // require strong title + artist confidence
  const targetDur = seed.durationSec && seed.durationSec > 0 ? seed.durationSec : 0;

  for (const c of candidates) {
    const url = c.play_url || c.downloadUrls.at(-1)?.url || "";
    if (!url) continue;

    const candDur = Number.parseInt(String(c.duration || 0), 10) || 0;
    if (targetDur >= 90 && candDur > 0 && candDur < 60) continue;
    if (targetDur >= 90 && candDur > 0 && Math.abs(candDur - targetDur) > 90) continue;

    const normCand = normMatchTitle(c.name);
    const tScore = titleScore(normSeed, normCand);
    if (tScore < 0) continue;

    if (hasUnrequestedVariant(c.name, seed.title, c.album)) continue;

    const overlap = countArtistOverlap(seedArtists, c.artist);
    if (seedArtists.length > 0 && overlap === 0) continue;

    let score = tScore + Math.min(overlap, 3) * 3;
    if (targetDur > 0 && candDur > 0) {
      const diff = Math.abs(candDur - targetDur);
      if (diff <= 10) score += 3;
      else if (diff <= 25) score += 1;
      else if (diff > 50) score -= 2;
    }
    if (c.playCount > 1_000_000) score += 1;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  if (!best) return null;
  const playUrl = best.play_url || best.downloadUrls.at(-1)?.url || "";
  if (!playUrl) return null;

  return {
    play_url: playUrl,
    id: best.id,
    name: best.name,
    artist: best.artist,
    audio_source: "jiosaavn",
    source: "jiosaavn",
    downloadUrls: best.downloadUrls,
  };
}

export function isPlainPlayableTranscoding(t: AnyRec): boolean {
  if (!t || typeof t !== "object") return false;
  if (t.snipped) return false;
  const proto = String(t.format?.protocol || "").toLowerCase();
  return proto === "hls" || proto === "progressive";
}

export async function matchSoundCloudFull(
  seed: FullAudioSeed,
  searchRaw: (query: string, limit: number) => Promise<AnyRec[]>,
  resolveStream: (track: AnyRec) => Promise<{ url: string; protocol: string } | null>
): Promise<FullAudioResult | null> {
  const normSeed = normMatchTitle(seed.title);
  if (!normSeed) return null;
  const seedArtists = splitArtistTokens(seed.artist);
  const firstArtist = seedArtists[0] || "";
  const query = `${normSeed} ${firstArtist}`.trim();
  const targetDur = seed.durationSec && seed.durationSec > 0 ? seed.durationSec : 0;

  let rawTracks: AnyRec[];
  try {
    rawTracks = await searchRaw(query, 15);
  } catch {
    return null;
  }

  const scored: Array<{ score: number; track: AnyRec }> = [];
  for (const t of rawTracks) {
    if (!t || typeof t !== "object" || !t.streamable) continue;
    const transcodings: AnyRec[] = Array.isArray(t.media?.transcodings)
      ? t.media.transcodings
      : [];
    if (!transcodings.some(isPlainPlayableTranscoding)) continue;

    const durSec = Math.round((Number(t.duration) || 0) / 1000);
    if (durSec < 90) continue;
    if (targetDur >= 90 && Math.abs(durSec - targetDur) > 25) continue;

    const rawTitle = String(t.title || "");
    const uploader = String(t.user?.username || "");
    if (!rawTitle) continue;
    if (hasUnrequestedVariant(rawTitle, seed.title)) continue;
    // Skip mashups joined with " x ", " / ", or " ★ "
    if (/\s[x×★/]\s/i.test(rawTitle) && !/\s[x×★/]\s/i.test(seed.title)) continue;
    // Skip live recordings unless requested
    if (/\blive\b/i.test(rawTitle) && !/\blive\b/i.test(seed.title)) continue;

    const candText = ` ${stripDiacritics(rawTitle.toLowerCase()).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()} `;
    const hasTitle =
      candText.includes(` ${normSeed} `) ||
      softPhonetic(candText).includes(` ${softPhonetic(normSeed)} `);
    if (!hasTitle) continue;

    const overlap = countArtistOverlap(seedArtists, `${rawTitle} ${uploader}`);
    if (seedArtists.length > 0 && overlap === 0) continue;

    let score = 4 + Math.min(overlap, 2) * 3;
    if (targetDur > 0) {
      const diff = Math.abs(durSec - targetDur);
      if (diff <= 6) score += 4;
      else if (diff <= 14) score += 2;
    }
    const normCand = normMatchTitle(rawTitle);
    if (normCand === normSeed) score += 2;
    if (t.user?.verified) score += 2;
    const plays = Number(t.playback_count) || 0;
    if (plays > 100_000) score += 1;

    scored.push({ score, track: t });
  }

  scored.sort((a, b) => b.score - a.score);

  for (const { track } of scored.slice(0, 3)) {
    const resolved = await resolveStream(track).catch(() => null);
    if (!resolved?.url) continue;
    const isHls =
      resolved.protocol === "hls" || /\.m3u8(\?|$)/i.test(resolved.url);
    return {
      play_url: resolved.url,
      id: `sc:${track.id}`,
      name: String(track.title || seed.title),
      artist: String(track.user?.username || seed.artist),
      audio_source: isHls ? "soundcloud-hls" : "soundcloud",
      source: "soundcloud",
    };
  }

  return null;
}

const COOKIE_TMP_PATH = "/tmp/musicapi-ytdlp-cookies.txt";
let cookiesWrittenB64: string | null = null;

export function getYtdlpCookieArgs(): string[] {
  const directPath = (process.env.YTDLP_COOKIES_PATH || "").trim();
  if (directPath && fs.existsSync(directPath)) {
    return ["--cookies", directPath];
  }
  const b64 = (process.env.YTDLP_COOKIES_B64 || "").trim();
  if (!b64) return [];
  try {
    if (cookiesWrittenB64 !== b64 || !fs.existsSync(COOKIE_TMP_PATH)) {
      const decoded = Buffer.from(b64, "base64").toString("utf-8");
      if (!decoded.trim()) return [];
      fs.writeFileSync(COOKIE_TMP_PATH, decoded, { mode: 0o600 });
      cookiesWrittenB64 = b64;
    }
    return ["--cookies", COOKIE_TMP_PATH];
  } catch {
    return [];
  }
}

export async function matchYoutubeFullAudio(
  seed: FullAudioSeed
): Promise<FullAudioResult | null> {
  const clean = normMatchTitle(seed.title);
  if (!clean) return null;
  const firstArtist = splitArtistTokens(seed.artist)[0] || seed.artist.split(",")[0].trim();
  const q = `${clean} ${firstArtist} official audio`.trim();
  const args = [
    "-J",
    "--no-warnings",
    "-f",
    "bestaudio[ext=m4a]/bestaudio",
    "--no-playlist",
    "--socket-timeout",
    "6",
    "--extractor-args",
    "youtube:player_client=android",
    ...getYtdlpCookieArgs(),
  ];
  if (process.env.YTDLP_NO_CHECK_CERT) args.push("--no-check-certificates");
  args.push(`ytsearch1:${q}`);

  try {
    const { stdout } = await execFileAsync(process.env.YTDLP_BIN || "yt-dlp", args, {
      timeout: 8500,
      maxBuffer: 10 * 1024 * 1024,
    });
    const info = JSON.parse(stdout) as AnyRec;
    const e = Array.isArray(info?.entries) ? info.entries[0] : info;
    if (!e?.url) return null;
    const et = normMatchTitle(e.title || "");
    if (clean && !` ${et} `.includes(` ${clean} `) && et !== clean) return null;
    return {
      play_url: String(e.url),
      id: String(e.id || ""),
      name: String(e.title || seed.title),
      artist: String(e.uploader || seed.artist),
      audio_source: "youtube",
      source: "youtube",
    };
  } catch {
    return null;
  }
}
