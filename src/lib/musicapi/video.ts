import { execFile } from "node:child_process";
import { ytdlpCookieArgs } from "@/lib/musicapi/ytdlp-cookies";
import { promisify } from "node:util";
import { TtlCache } from "./cache";

const execFileAsync = promisify(execFile);

type AnyRec = Record<string, any>;

export interface VideoFormat {
  format_id: string | null;
  ext: string;
  height: number;
  fps: number | null;
  url: string;
}

export interface AudioFormat {
  format_id: string | null;
  ext: string;
  abr: number | null;
  url: string;
}

export interface ResolvedVideo {
  video_id: string;
  title: string;
  channel: string;
  duration: number | null;
  thumbnail: string | null;
  video: VideoFormat[];
  audio: AudioFormat;
  default_quality: number;
  best_video_url: string;
}

const MISS = Symbol("MISS");
const cache = new TtlCache<ResolvedVideo | typeof MISS>(300, 50);

function fmtRank(ext: string): number {
  return ext === "mp4" ? 2 : 1;
}

function normYtdlpInfo(info: AnyRec | null | undefined): ResolvedVideo | null {
  if (!info || typeof info !== "object") return null;
  const formats = Array.isArray(info.formats) ? info.formats : [];
  const byHeight = new Map<number, VideoFormat>();
  const combined: VideoFormat[] = [];

  for (const f of formats) {
    if (!f?.url) continue;
    if (!f.vcodec || f.vcodec === "none") continue;
    if (f.ext !== "mp4" && f.ext !== "webm") continue;
    const height = Number(f.height) || 0;
    if (!height) continue;
    const cand: VideoFormat = {
      format_id: f.format_id ? String(f.format_id) : null,
      ext: String(f.ext),
      height,
      fps: typeof f.fps === "number" ? f.fps : null,
      url: String(f.url),
    };
    if (!f.acodec || f.acodec === "none") {
      const cur = byHeight.get(height);
      if (!cur || fmtRank(cand.ext) > fmtRank(cur.ext)) {
        byHeight.set(height, cand);
      }
    } else {
      combined.push(cand);
    }
  }

  let video = [...byHeight.values()].sort((a, b) => b.height - a.height);
  combined.sort((a, b) => b.height - a.height || fmtRank(b.ext) - fmtRank(a.ext));

  let bestAudioScore: [number, number] | null = null;
  let audio: AudioFormat | null = null;
  for (const f of formats) {
    if (!f?.url) continue;
    if (!f.acodec || f.acodec === "none") continue;
    if (f.vcodec && f.vcodec !== "none") continue;
    if (f.ext !== "m4a" && f.ext !== "webm") continue;
    const score: [number, number] = [f.ext === "m4a" ? 1 : 0, Number(f.abr) || 0];
    if (
      !bestAudioScore ||
      score[0] > bestAudioScore[0] ||
      (score[0] === bestAudioScore[0] && score[1] > bestAudioScore[1])
    ) {
      bestAudioScore = score;
      audio = {
        format_id: f.format_id ? String(f.format_id) : null,
        ext: String(f.ext),
        abr: typeof f.abr === "number" ? f.abr : null,
        url: String(f.url),
      };
    }
  }

  if (video.length === 0 && combined.length > 0) video = [combined[0]];
  if (!audio && combined.length > 0) {
    audio = {
      format_id: combined[0].format_id,
      ext: combined[0].ext,
      abr: null,
      url: combined[0].url,
    };
  }
  if (video.length === 0 || !audio) return null;

  const def = video.find((v) => v.height === 720) || video[0];
  return {
    video_id: String(info.id || ""),
    title: String(info.title || ""),
    channel: String(info.channel || info.uploader || ""),
    duration: typeof info.duration === "number" ? info.duration : null,
    thumbnail: info.thumbnail ? String(info.thumbnail) : null,
    video,
    audio,
    default_quality: def.height,
    best_video_url: def.url,
  };
}

async function runYtdlp(target: string): Promise<AnyRec | null> {
  const args = [
    "-J",
    "--no-warnings",
    "--skip-download",
    "--no-playlist",
    "--socket-timeout",
    "10",
    "--extractor-args",
    "youtube:player_client=android",
  ];
  if (process.env.YTDLP_NO_CHECK_CERT) {
    args.push("--no-check-certificates");
  }
  args.push(...ytdlpCookieArgs());
  args.push(target);
  try {
    const { stdout } = await execFileAsync(process.env.YTDLP_BIN || "yt-dlp", args, {
      timeout: 20000,
      maxBuffer: 15 * 1024 * 1024,
    });
    return JSON.parse(stdout) as AnyRec;
  } catch {
    return null;
  }
}

export async function resolveVideo(
  title: string,
  artist: string
): Promise<ResolvedVideo | null> {
  const query = `${(title || "").trim()} ${(artist || "").trim()}`.trim();
  if (!query) return null;
  const key = `resolve:${query.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit === MISS ? null : hit;

  const info = await runYtdlp(`ytsearch5:${query}`);
  const entries = Array.isArray(info?.entries) ? info.entries : info ? [info] : [];
  let result: ResolvedVideo | null = null;
  for (const entry of entries) {
    const norm = normYtdlpInfo(entry);
    if (norm) {
      result = norm;
      break;
    }
  }
  cache.set(key, result ?? MISS, result ? 300 : 30);
  return result;
}

export async function resolveVideoById(videoId: string): Promise<ResolvedVideo | null> {
  const vid = (videoId || "").trim();
  if (!vid || !/^[A-Za-z0-9_-]{6,20}$/.test(vid)) return null;
  const key = `by_id:${vid}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit === MISS ? null : hit;

  const info = await runYtdlp(`https://www.youtube.com/watch?v=${vid}`);
  const result = normYtdlpInfo(info);
  cache.set(key, result ?? MISS, result ? 300 : 30);
  return result;
}
