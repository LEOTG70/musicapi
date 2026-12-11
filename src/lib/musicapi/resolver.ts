import { execFile } from "node:child_process";
import { ytdlpCookieArgs } from "@/lib/musicapi/ytdlp-cookies";
import { promisify } from "node:util";
import { fetchWithTimeout, sleep, TtlCache } from "./cache";
import { cfGet } from "./cf-clearance";
import { detectMood, searchTracks as jsSearchTracks, type TrackItem } from "./music-api";
import {
  spotifyGetAlbumTracks,
  spotifyGetArtistDetails,
  spotifyGetPlaylistTracks,
  spotifyGetTrackDetails,
} from "./spotify";

const execFileAsync = promisify(execFile);

type AnyRec = Record<string, any>;

const UA = { "User-Agent": "MusicAPI/3.6.0" };
const ITUNES = "https://itunes.apple.com";
const SC_API = "https://api-v2.soundcloud.com";
const SC_PAGE = "https://soundcloud.com";
const SC_UA = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
};
const TUNEIN_TUNE = "https://opml.radiotime.com/Tune.ashx";
const SP_ID_RE = /^[A-Za-z0-9]{22}$/;

export class UnsupportedKindError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "UnsupportedKindError";
  }
}

export class NotFoundError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "NotFoundError";
  }
}

export class UpstreamError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "UpstreamError";
  }
}

export class InvalidUrlError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "InvalidUrlError";
  }
}

const cache = new TtlCache<any>(180, 200);

export function resolverAvailable(): boolean {
  return true;
}

export function parseMusicUrl(
  url: string
): { source: "spotify" | "apple" | "soundcloud"; kind: string; id: string } | null {
  if (!url || typeof url !== "string") return null;
  const u = url.trim();
  if (!u) return null;

  if (u.startsWith("spotify:")) {
    const parts = u.split(":");
    if (
      parts.length === 3 &&
      ["track", "album", "playlist", "artist"].includes(parts[1]) &&
      SP_ID_RE.test(parts[2])
    ) {
      return { source: "spotify", kind: parts[1], id: parts[2] };
    }
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.replace(/^\/+|\/+$/g, "");

  if (host === "open.spotify.com" || host === "www.open.spotify.com") {
    const m = /^(track|album|playlist|artist)\/([A-Za-z0-9]{22})$/.exec(path);
    if (m && SP_ID_RE.test(m[2])) {
      return { source: "spotify", kind: m[1], id: m[2] };
    }
    return null;
  }

  if (
    host === "music.apple.com" ||
    host === "www.music.apple.com" ||
    host === "itunes.apple.com"
  ) {
    const alb = /^[a-z]{2}\/album\/[^/]+\/(\d+)$/.exec(path);
    if (alb) {
      const trackId = parsed.searchParams.get("i");
      if (trackId && /^\d+$/.test(trackId)) {
        return { source: "apple", kind: "track", id: trackId };
      }
      return { source: "apple", kind: "album", id: alb[1] };
    }
    const art = /^[a-z]{2}\/artist\/[^/]+\/(\d+)$/.exec(path);
    if (art) return { source: "apple", kind: "artist", id: art[1] };
    const pl = /^[a-z]{2}\/playlist\/[^/]+\/(pl\.[A-Za-z0-9]+)$/.exec(path);
    if (pl) return { source: "apple", kind: "playlist", id: pl[1] };
    return null;
  }

  if (
    host === "soundcloud.com" ||
    host === "www.soundcloud.com" ||
    host === "m.soundcloud.com"
  ) {
    const parts = path.split("/").filter(Boolean);
    if (parts.length >= 3 && parts[1] === "sets") {
      return { source: "soundcloud", kind: "playlist", id: u };
    }
    if (parts.length === 2) {
      return { source: "soundcloud", kind: "track", id: u };
    }
    if (parts.length === 1) {
      return { source: "soundcloud", kind: "artist", id: u };
    }
    return null;
  }
  return null;
}

// =========================================================================
// Apple Music / iTunes Search & RSS
// =========================================================================

async function itunesRequest(
  path: string,
  params: Record<string, string | number>
): Promise<AnyRec> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchWithTimeout(ITUNES + path, {
        params,
        headers: UA,
        timeoutMs: 12000,
      });
      if (r.status === 404) throw new NotFoundError("iTunes lookup: not found");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as AnyRec;
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      lastErr = err;
      if (attempt === 0) await sleep(600);
    }
  }
  throw new UpstreamError(`iTunes request failed: ${String(lastErr)}`);
}

function appleArtwork(url100: unknown): string {
  if (!url100) return "";
  return String(url100).replace("100x100bb.jpg", "600x600bb.jpg");
}

function normAppleTrack(t: unknown): TrackItem | null {
  if (!t || typeof t !== "object") return null;
  const r = t as AnyRec;
  const tid = r.trackId;
  const name = r.trackName || "";
  if (!tid || !name) return null;
  const rd = String(r.releaseDate || "");
  return {
    id: `am:${tid}`,
    name: String(name),
    artist: String(r.artistName || "Unknown Artist"),
    album: String(r.collectionName || ""),
    albumId: r.collectionId ? `am:${r.collectionId}` : "",
    artistId: r.artistId ? `am:${r.artistId}` : "",
    duration: String(Math.floor((Number(r.trackTimeMillis) || 0) / 1000)),
    year: rd.slice(0, 4),
    playCount: 0,
    play_url: "",
    preview_url: String(r.previewUrl || ""),
    audio_source: "apple-preview",
    source: "apple",
    downloadUrls: [],
    image: appleArtwork(r.artworkUrl100) || "/static/default-album.png",
    language: "",
    url: String(r.trackViewUrl || ""),
    mood: detectMood(String(name), String(r.collectionName || "")),
  };
}

export async function appleSearchTracks(query: string, limit = 10): Promise<TrackItem[]> {
  const key = `am:search:${query.trim().toLowerCase()}:${limit}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;
  const d = await itunesRequest("/search", {
    term: query,
    media: "music",
    entity: "song",
    limit,
  });
  const out = (Array.isArray(d.results) ? d.results : [])
    .map(normAppleTrack)
    .filter((t): t is TrackItem => t !== null);
  cache.set(key, out);
  return out;
}

export async function appleGetTrack(trackId: string): Promise<TrackItem | null> {
  const tid = String(trackId || "").replace(/^am:/, "").trim();
  if (!/^\d+$/.test(tid)) return null;
  const key = `am:track:${tid}`;
  const hit = cache.get(key) as TrackItem | undefined;
  if (hit !== undefined) return hit;
  const d = await itunesRequest("/lookup", { id: tid, entity: "song" });
  let out: TrackItem | null = null;
  for (const r of Array.isArray(d.results) ? d.results : []) {
    if (r?.wrapperType === "track" && String(r.trackId) === tid) {
      out = normAppleTrack(r);
      break;
    }
  }
  if (out) cache.set(key, out);
  return out;
}

function normTitle(s: string): string {
  return String(s || "")
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/feat\.?|ft\.?|featuring/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function youtubeFullAudio(
  title: string,
  artist: string
): Promise<Record<string, string> | null> {
  const clean = normTitle(title);
  const q = `${clean} ${artist} official audio`.trim();
  const args = [
    "-J",
    "--no-warnings",
    "-f",
    "bestaudio[ext=m4a]/bestaudio",
    "--no-playlist",
    "--socket-timeout",
    "8",
    ...ytdlpCookieArgs(),
    "--extractor-args",
    "youtube:player_client=android,web_safari",
    `ytsearch1:${q}`,
  ];
  try {
    const { stdout } = await execFileAsync(process.env.YTDLP_BIN || "yt-dlp", args, {
      timeout: 15000,
      maxBuffer: 10 * 1024 * 1024,
    });
    const info = JSON.parse(stdout) as AnyRec;
    const e = Array.isArray(info?.entries) ? info.entries[0] : info;
    if (!e?.url) return null;
    const et = normTitle(e.title || "");
    if (clean && !` ${et} `.includes(` ${clean} `) && et !== clean) return null;
    return {
      play_url: String(e.url),
      id: String(e.id || ""),
      name: String(e.title || ""),
      artist: String(e.uploader || ""),
      source: "youtube",
    };
  } catch {
    return null;
  }
}

export async function appleFullAudio(
  trackId: string
): Promise<Record<string, string> | null> {
  const tid = String(trackId || "").replace(/^am:/, "").trim();
  if (!/^\d+$/.test(tid)) return null;
  const key = `am:fullaudio:${tid}`;
  const hit = cache.get(key) as Record<string, string> | undefined;
  if (hit !== undefined) return hit;

  const track = await appleGetTrack(tid);
  if (!track) return null;
  const title = normTitle(track.name);
  const artist = String(track.artist || "");
  if (!title) return null;
  const artistL = artist.trim().toLowerCase();

  const cands: TrackItem[] = [];
  const seen = new Set<string>();
  const queries = [`${title} ${artist}`.trim(), title];
  for (const q of queries) {
    try {
      for (const c of await jsSearchTracks(q, 0, 5)) {
        if (c.id && !seen.has(c.id)) {
          seen.add(c.id);
          cands.push(c);
        }
      }
    } catch {
      continue;
    }
  }

  let best: TrackItem | null = null;
  let bestScore = 2;
  for (const c of cands) {
    const url = c.play_url || c.downloadUrls.at(-1)?.url;
    if (!url) continue;
    const ct = normTitle(c.name);
    if (ct !== title && !ct.startsWith(title) && !title.startsWith(ct)) continue;
    const ca = c.artist.trim().toLowerCase();
    const raw = c.name.toLowerCase();
    let s = ct === title ? 3 : 1;
    if (artistL && (artistL.includes(ca) || ca.includes(artistL))) s += 3;
    if (raw.includes("karaoke") || raw.includes("instrumental")) s -= 4;
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  if (best && bestScore >= 6) {
    const url = best.play_url || best.downloadUrls.at(-1)?.url || "";
    if (url) {
      const out = {
        play_url: url,
        id: best.id,
        name: best.name,
        artist: best.artist,
        source: "jiosaavn",
      };
      cache.set(key, out);
      return out;
    }
  }
  const yt = await youtubeFullAudio(track.name, artist);
  if (yt) {
    cache.set(key, yt);
    return yt;
  }
  return null;
}

export async function appleGetAlbumTracks(albumId: string): Promise<TrackItem[]> {
  const cid = String(albumId || "").replace(/^am:/, "").trim();
  if (!/^\d+$/.test(cid)) return [];
  const key = `am:album:${cid}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;
  const d = await itunesRequest("/lookup", { id: cid, entity: "song", limit: 200 });
  const out = (Array.isArray(d.results) ? d.results : [])
    .filter((r: AnyRec) => r?.wrapperType === "track")
    .map(normAppleTrack)
    .filter((t): t is TrackItem => t !== null);
  cache.set(key, out);
  return out;
}

export async function appleGetAlbumInfo(albumId: string): Promise<AnyRec | null> {
  const cid = String(albumId || "").replace(/^am:/, "").trim();
  if (!/^\d+$/.test(cid)) return null;
  const d = await itunesRequest("/lookup", { id: cid });
  for (const r of Array.isArray(d.results) ? d.results : []) {
    if (r?.wrapperType === "collection") {
      return {
        id: `am:${cid}`,
        name: String(r.collectionName || ""),
        artist: String(r.artistName || ""),
        image: appleArtwork(r.artworkUrl100),
        year: String(r.releaseDate || "").slice(0, 4),
      };
    }
  }
  return null;
}

export async function appleGetArtist(artistId: string): Promise<AnyRec | null> {
  const aid = String(artistId || "").replace(/^am:/, "").trim();
  if (!/^\d+$/.test(aid)) return null;
  const key = `am:artist:${aid}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;
  const d = await itunesRequest("/lookup", { id: aid, entity: "song", limit: 10 });
  let name = "";
  let image = "";
  const tracks: TrackItem[] = [];
  for (const r of Array.isArray(d.results) ? d.results : []) {
    if (r?.wrapperType === "artist") {
      name = String(r.artistName || "");
    } else if (r?.wrapperType === "track") {
      if (!image) image = appleArtwork(r.artworkUrl100);
      const t = normAppleTrack(r);
      if (t) tracks.push(t);
    }
  }
  if (!name && tracks.length === 0) return null;
  const out = {
    id: `am:${aid}`,
    name: name || "Unknown Artist",
    image: image || "/static/default-album.png",
    follower_count: "",
    bio: "",
    top_songs: tracks,
    top_albums: [],
    related_artists: [],
  };
  cache.set(key, out);
  return out;
}

const CHART_KINDS: Record<string, string> = {
  songs: "topsongs",
  albums: "topalbums",
  videos: "topmusicvideos",
};

let genreCache: { at: number; data: Array<{ id: string; name: string }> | null } = {
  at: 0,
  data: null,
};
const GENRE_TTL_MS = 3600 * 1000;

async function rssGet(url: string): Promise<AnyRec> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchWithTimeout(url, { headers: UA, timeoutMs: 12000 });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as AnyRec;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await sleep(600);
    }
  }
  throw new UpstreamError(`iTunes RSS request failed: ${String(lastErr)}`);
}

function rssImage(images: unknown): string {
  let best = "";
  for (const im of Array.isArray(images) ? images : []) {
    const label = String(im?.label || "");
    if (label) best = label;
  }
  if (!best) return "";
  return best
    .replace("170x170bb.png", "600x600bb.png")
    .replace("170x170bb.jpg", "600x600bb.jpg");
}

function entryLinks(entry: AnyRec): AnyRec[] {
  const link = entry?.link;
  if (Array.isArray(link)) return link.filter((x) => x && typeof x === "object");
  if (link && typeof link === "object") return [link];
  return [];
}

function labelOf(obj: unknown): string {
  return obj && typeof obj === "object" ? String((obj as AnyRec).label || "") : "";
}

function rssIds(entry: AnyRec): Record<string, string> {
  const ids: Record<string, string> = {};
  const imId = String(entry?.id?.attributes?.["im:id"] || "");
  if (/^\d+$/.test(imId)) ids.im_id = imId;
  for (const link of entryLinks(entry)) {
    const href = String(link?.attributes?.href || "");
    if (!href) continue;
    const m = /\/album\/[^/]+\/(\d+)/.exec(href);
    if (m && !ids.collection_id) ids.collection_id = m[1];
    try {
      const i = new URL(href).searchParams.get("i");
      if (i && /^\d+$/.test(i) && !ids.track_id) ids.track_id = i;
    } catch {
      // ignore malformed URL
    }
  }
  return ids;
}

function normRssEntry(entry: AnyRec, rank: number, kind: string): AnyRec | null {
  if (!entry || typeof entry !== "object") return null;
  const name = labelOf(entry["im:name"]);
  if (!name) return null;
  let artist = labelOf(entry["im:artist"]);
  if (!artist) {
    const title = labelOf(entry.title);
    if (title.includes(" - ")) artist = title.split(" - ").slice(1).join(" - ").trim();
  }
  const ids = rssIds(entry);
  const coll = entry["im:collection"];
  const collName = coll && typeof coll === "object" ? labelOf(coll["im:name"]) : "";
  const itemCount = labelOf(entry["im:itemCount"]);
  let url = "";
  for (const link of entryLinks(entry)) {
    if (link?.attributes?.rel === "alternate") {
      url = String(link.attributes.href || "");
      break;
    }
  }
  const rawId =
    kind === "albums" ? ids.collection_id || ids.im_id : ids.track_id || ids.im_id;
  return {
    rank,
    id: rawId ? `am:${rawId}` : "",
    name,
    artist: artist || "Unknown Artist",
    album: kind === "songs" ? collName : name,
    albumId: ids.collection_id ? `am:${ids.collection_id}` : "",
    artistId: "",
    duration: "",
    year: "",
    play_url: "",
    preview_url: "",
    audio_source: kind === "songs" ? "apple-preview" : "",
    source: "apple",
    image: rssImage(entry["im:image"]) || "/static/default-album.png",
    url,
    track_count: /^\d+$/.test(itemCount) ? Number.parseInt(itemCount, 10) : 0,
  };
}

async function enrichSongPreviews(entries: AnyRec[]): Promise<AnyRec[]> {
  const tids = entries
    .map((e) => (typeof e.id === "string" && e.id.startsWith("am:") ? e.id.slice(3) : ""))
    .filter((id) => /^\d+$/.test(id));
  if (tids.length === 0) return entries;
  try {
    const d = await itunesRequest("/lookup", { id: tids.join(","), entity: "song" });
    const byId = new Map<string, AnyRec>();
    for (const r of Array.isArray(d.results) ? d.results : []) {
      if (r?.wrapperType === "track" && r.trackId) {
        byId.set(String(r.trackId), r);
      }
    }
    for (const e of entries) {
      const r = byId.get(String(e.id || "").slice(3));
      if (r) {
        e.preview_url = String(r.previewUrl || "");
        e.duration = String(Math.floor((Number(r.trackTimeMillis) || 0) / 1000));
        e.year = String(r.releaseDate || "").slice(0, 4);
        e.artistId = r.artistId ? `am:${r.artistId}` : "";
      }
    }
  } catch {
    // Best-effort enrichment
  }
  return entries;
}

function feedEntries(feed: AnyRec): AnyRec[] {
  const raw = feed?.feed?.entry;
  if (Array.isArray(raw)) return raw.filter((x) => x && typeof x === "object");
  if (raw && typeof raw === "object") return [raw];
  return [];
}

export async function appleCharts(
  kind = "songs",
  country = "us",
  limit = 10
): Promise<AnyRec> {
  if (!CHART_KINDS[kind]) {
    throw new InvalidUrlError("kind must be songs, albums or videos");
  }
  const cc = String(country || "us").trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(cc)) {
    throw new InvalidUrlError("country must be a 2-letter storefront code");
  }
  const lim = Math.max(1, Math.min(Math.trunc(limit), 50));
  const key = `am:chart:${kind}:${cc}:${lim}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;

  const feed = await rssGet(`${ITUNES}/${cc}/rss/${CHART_KINDS[kind]}/limit=${lim}/json`);
  let entries = feedEntries(feed)
    .map((x, i) => normRssEntry(x, i + 1, kind))
    .filter((e): e is AnyRec => e !== null);
  if (kind === "songs") entries = await enrichSongPreviews(entries);
  const out = {
    kind,
    country: cc,
    limit: lim,
    entries,
    source: "itunes-rss",
    note: entries.length === 0 ? "No iTunes chart for this storefront — try country=us." : "",
  };
  cache.set(key, out);
  return out;
}

export async function appleGenres(): Promise<Array<{ id: string; name: string }>> {
  if (genreCache.data && Date.now() - genreCache.at < GENRE_TTL_MS) {
    return genreCache.data;
  }
  const r = await fetchWithTimeout(
    `${ITUNES}/WebObjects/MZStoreServices.woa/ws/genres?id=34`,
    { headers: UA, timeoutMs: 12000 }
  );
  if (!r.ok) throw new UpstreamError(`iTunes genres HTTP ${r.status}`);
  const data = (await r.json()) as AnyRec;
  const subs = (data?.["34"]?.subgenres || {}) as Record<string, AnyRec>;
  const out = Object.values(subs)
    .filter((v) => v?.id && v?.name)
    .map((v) => ({ id: String(v.id), name: String(v.name) }));
  genreCache = { at: Date.now(), data: out };
  return out;
}

export async function appleGenreCharts(genreId: string, limit = 10): Promise<AnyRec | null> {
  const gid = String(genreId || "").trim();
  const genres = await appleGenres();
  const found = genres.find((g) => g.id === gid);
  if (!found) return null;
  const lim = Math.max(1, Math.min(Math.trunc(limit), 50));
  const key = `am:genre:${gid}:${lim}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;

  const [songsFeed, albumsFeed] = await Promise.all([
    rssGet(`${ITUNES}/us/rss/topsongs/limit=${lim}/genre=${gid}/json`),
    rssGet(`${ITUNES}/us/rss/topalbums/limit=${lim}/genre=${gid}/json`),
  ]);
  const sEntries = await enrichSongPreviews(
    feedEntries(songsFeed)
      .map((x, i) => normRssEntry(x, i + 1, "songs"))
      .filter((e): e is AnyRec => e !== null)
  );
  const aEntries = feedEntries(albumsFeed)
    .map((x, i) => normRssEntry(x, i + 1, "albums"))
    .filter((e): e is AnyRec => e !== null);
  const out = {
    genre: found,
    country: "us",
    songs: sEntries,
    albums: aEntries,
    source: "itunes-rss",
  };
  cache.set(key, out);
  return out;
}

export async function appleBrowse(limit = 10): Promise<AnyRec> {
  const lim = Math.max(1, Math.min(Math.trunc(limit), 25));
  const key = `am:browse:${lim}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;

  const [genres, charts, albums] = await Promise.all([
    appleGenres(),
    appleCharts("songs", "us", lim),
    appleCharts("albums", "us", lim),
  ]);
  const out = {
    genres,
    top_songs: charts.entries || [],
    top_albums: albums.entries || [],
    country: "us",
    playlists_available: false,
    note: "Apple Music curated playlists need the MusicKit API (paid developer token) — no free endpoint returns them.",
  };
  cache.set(key, out);
  return out;
}

export async function appleSearchAll(query: string, limit = 10): Promise<AnyRec> {
  const q = (query || "").trim();
  if (!q) return { songs: [], albums: [], artists: [], topQuery: [] };
  const key = `am:searchall:${q.toLowerCase()}:${limit}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;

  const fetchAlbums = async (): Promise<AnyRec[]> => {
    try {
      const d = await itunesRequest("/search", {
        term: q,
        media: "music",
        entity: "album",
        limit,
      });
      return (Array.isArray(d.results) ? d.results : [])
        .filter((r: AnyRec) => r?.collectionId)
        .map((r: AnyRec) => ({
          id: `am:${r.collectionId}`,
          name: String(r.collectionName || ""),
          artist: String(r.artistName || "Unknown Artist"),
          image: appleArtwork(r.artworkUrl100) || "/static/default-album.png",
          year: String(r.releaseDate || "").slice(0, 4),
          track_count: Number(r.trackCount) || 0,
          url: String(r.collectionViewUrl || ""),
          source: "apple",
          type: "album",
        }));
    } catch {
      return [];
    }
  };

  const fetchArtistImage = async (aid: string): Promise<string> => {
    try {
      const d = await itunesRequest("/lookup", { id: aid, entity: "song", limit: 1 });
      for (const r of Array.isArray(d.results) ? d.results : []) {
        if (r?.wrapperType === "track") return appleArtwork(r.artworkUrl100);
      }
    } catch {
      // ignore
    }
    return "";
  };

  const fetchArtists = async (): Promise<AnyRec[]> => {
    try {
      const d = await itunesRequest("/search", {
        term: q,
        media: "music",
        entity: "musicArtist",
        limit,
      });
      const list = (Array.isArray(d.results) ? d.results : [])
        .filter((r: AnyRec) => r?.artistId)
        .map((r: AnyRec) => ({
          id: `am:${r.artistId}`,
          name: String(r.artistName || ""),
          artist: String(r.artistName || ""),
          image: "",
          genre: String(r.primaryGenreName || ""),
          url: String(r.artistLinkUrl || ""),
          source: "apple",
          type: "artist",
        }));
      const imgs = await Promise.all(list.map((a) => fetchArtistImage(a.id.slice(3))));
      return list.map((a, i) => ({ ...a, image: imgs[i] || "/static/default-album.png" }));
    } catch {
      return [];
    }
  };

  const [songs, albums, artists] = await Promise.all([
    appleSearchTracks(q, limit).catch(() => []),
    fetchAlbums(),
    fetchArtists(),
  ]);

  const out = {
    songs,
    albums,
    playlists: [],
    artists,
    topQuery: songs.length > 0 ? [{ ...songs[0], type: "song" }] : [],
    sectionsOrder: ["topQuery", "songs", "albums", "artists"],
  };
  cache.set(key, out);
  return out;
}

// =========================================================================
// Apple Music Live Radio (free via TuneIn)
// =========================================================================

export const APPLE_RADIO_STATIONS = [
  {
    id: "apple-music-1",
    name: "Apple Music 1",
    tagline: "The new music that matters.",
    description:
      "Apple Music 1 is the center for pop culture conversation and artist-led programming — a global destination for artists to release new music, break news, and speak directly to fans.",
    apple_station_id: "ra.978194965",
    tunein_id: "s345732",
    image: "https://cdn-profiles.tunein.com/s345732/images/logod.png",
    url: "https://music.apple.com/us/station/apple-music-1/ra.978194965",
  },
  {
    id: "apple-music-hits",
    name: "Apple Music Hits",
    tagline: "The sounds of the season.",
    description:
      "Apple Music Hits offers a full catalog of music that fans know and love from the '80s, '90s and 2000s.",
    apple_station_id: "ra.1498155548",
    tunein_id: "s345724",
    image: "https://cdn-profiles.tunein.com/s345724/images/logod.png",
    url: "https://music.apple.com/us/station/apple-music-hits/ra.1498155548",
  },
  {
    id: "apple-music-country",
    name: "Apple Music Country",
    tagline: "Where it sounds like home.",
    description:
      "As country music grows into a diverse, global force, Apple Music Country is its definitive home.",
    apple_station_id: "ra.1498157166",
    tunein_id: "s345725",
    image: "https://cdn-profiles.tunein.com/s345725/images/logod.png",
    url: "https://music.apple.com/us/station/apple-music-country/ra.1498157166",
  },
  {
    id: "apple-musica-uno",
    name: "Apple Música Uno",
    tagline: "Latin music's new home.",
    description:
      "A celebration of Latin music's diversity, from reggaetón to Música Mexicana.",
    apple_station_id: "ra.1740613864",
    tunein_id: "s345727",
    image: "https://cdn-profiles.tunein.com/s345727/images/logod.png",
    url: "https://music.apple.com/us/station/apple-m%C3%BAsica-uno/ra.1740613864",
  },
  {
    id: "apple-music-club",
    name: "Apple Music Club",
    tagline: "Where the mix never ends.",
    description:
      "Apple Music Club is a sonic space for anyone who loves dance and electronic music, curating global DJ mixes and club culture.",
    apple_station_id: "ra.1740613859",
    tunein_id: "s345726",
    image: "https://cdn-profiles.tunein.com/s345726/images/logod.png",
    url: "https://music.apple.com/us/station/apple-music-club/ra.1740613859",
  },
  {
    id: "apple-music-chill",
    name: "Apple Music Chill",
    tagline: "Listen and let go.",
    description:
      "Apple Music Chill is an escape, a refuge, a sanctuary in sound.",
    apple_station_id: "ra.1740614260",
    tunein_id: "s345733",
    image: "https://cdn-profiles.tunein.com/s345733/images/logod.png",
    url: "https://music.apple.com/us/station/apple-music-chill/ra.1740614260",
  },
];

export function appleRadioStations(): AnyRec[] {
  return APPLE_RADIO_STATIONS.map((s) => ({
    ...s,
    live: true,
    audio_kind: "live",
    stream_endpoint: `/api/apple/radio/${s.id}/stream`,
    note: "Live radio via TuneIn (Apple's free distribution partner) — no Apple Music subscription needed.",
  }));
}

export function appleRadioStation(stationId: string): AnyRec | null {
  const id = String(stationId || "").trim().toLowerCase();
  const s = APPLE_RADIO_STATIONS.find((x) => x.id === id);
  if (!s) return null;
  return {
    ...s,
    live: true,
    audio_kind: "live",
    stream_endpoint: `/api/apple/radio/${s.id}/stream`,
  };
}

export async function appleRadioStreamUrl(stationId: string): Promise<string | null> {
  const st = appleRadioStation(stationId);
  if (!st) return null;
  try {
    const r = await fetchWithTimeout(TUNEIN_TUNE, {
      params: {
        id: st.tunein_id,
        partnerId: "RadioTime",
        formats: "mp3,aac,hls",
        render: "json",
      },
      headers: UA,
      timeoutMs: 12000,
    });
    if (!r.ok) return null;
    const data = (await r.json()) as AnyRec;
    const body = Array.isArray(data?.body) ? data.body : [];
    for (const el of body) {
      if (el?.element === "audio" && String(el.url || "").includes("m3u8")) {
        return String(el.url);
      }
    }
    for (const el of body) {
      const url = String(el?.url || "");
      if (url && !url.includes("notcompatible")) return url;
    }
    return null;
  } catch {
    return null;
  }
}

export async function appleRadioNowPlaying(stationId: string): Promise<string> {
  const st = appleRadioStation(stationId);
  if (!st) return "";
  try {
    const r = await fetchWithTimeout("https://opml.radiotime.com/Search.ashx", {
      params: { query: st.name },
      headers: UA,
      timeoutMs: 10000,
    });
    if (!r.ok) return "";
    const xml = await r.text();
    const outlineRe = /<outline\b([^>]*)\/?>/g;
    for (const m of xml.matchAll(outlineRe)) {
      const attrs = m[1];
      if (!attrs.includes(`guide_id="${st.tunein_id}"`)) continue;
      const playing = /\bplaying="([^"]*)"/.exec(attrs)?.[1];
      const subtext = /\bsubtext="([^"]*)"/.exec(attrs)?.[1];
      if (playing || subtext) return playing || subtext || "";
    }
  } catch {
    // optional metadata
  }
  return "";
}

// =========================================================================
// SoundCloud api-v2 (client_id discovered from __sc_hydration)
// =========================================================================

let scCidCache = { value: "", at: 0 };
const SC_CID_TTL_MS = 1800 * 1000;

function extractScClientId(html: string): string {
  const m = /window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);<\/script>/.exec(html);
  if (!m || !m[1]) return "";
  try {
    const data = JSON.parse(m[1]) as AnyRec[];
    for (const entry of data) {
      if (entry?.hydratable === "apiClient" && entry.data?.id) {
        return String(entry.data.id);
      }
    }
  } catch {
    return "";
  }
  return "";
}

async function getScClientId(forceRefresh = false): Promise<string> {
  const envCid = (process.env.SOUNDCLOUD_CLIENT_ID || "").trim();
  if (envCid) return envCid;
  if (!forceRefresh && scCidCache.value && Date.now() - scCidCache.at < SC_CID_TTL_MS) {
    return scCidCache.value;
  }
  try {
    const r = await cfGet(SC_PAGE, { headers: SC_UA, timeoutMs: 12000 });
    if (r.ok) {
      const cid = extractScClientId(await r.text());
      if (cid) {
        scCidCache = { value: cid, at: Date.now() };
        return cid;
      }
    }
  } catch {
    // ignore
  }
  return scCidCache.value;
}

async function scGet(
  path: string,
  params?: Record<string, string | number>,
  forceRefresh = false
): Promise<AnyRec> {
  let cid = await getScClientId(forceRefresh);
  if (!cid) throw new UpstreamError("SoundCloud client_id unavailable");
  const q: Record<string, string | number> = { ...(params || {}), client_id: cid };
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await cfGet(SC_API + path, { params: q, headers: SC_UA, timeoutMs: 12000 });
      if ((r.status === 401 || r.status === 403) && attempt === 0) {
        cid = await getScClientId(true);
        if (cid) {
          q.client_id = cid;
          continue;
        }
        throw new UpstreamError("SoundCloud rejected the client_id (401/403)");
      }
      if (r.status === 404) throw new NotFoundError(`SoundCloud ${path}: not found`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as AnyRec;
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      lastErr = err;
      if (attempt === 0) await sleep(600);
    }
  }
  throw new UpstreamError(`SoundCloud request failed (${path}): ${String(lastErr)}`);
}

function scImage(url: unknown): string {
  if (!url) return "";
  return String(url).replace("-large.jpg", "-t500x500.jpg");
}

function normScTrack(raw: unknown, streamUrl?: string): TrackItem | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as AnyRec;
  if (t.track && typeof t.track === "object") return normScTrack(t.track, streamUrl);
  const tid = t.id;
  const name = t.title || "";
  if (!tid || !name) return null;
  const user = t.user || {};
  return {
    id: `sc:${tid}`,
    name: String(name),
    artist: String(user.username || "Unknown Artist"),
    album: "",
    albumId: "",
    artistId: user.id ? `sc:${user.id}` : "",
    duration: String(Math.floor((Number(t.duration) || 0) / 1000)),
    year: String(t.created_at || "").slice(0, 4),
    playCount: Number(t.playback_count) || 0,
    play_url:
      streamUrl !== undefined
        ? streamUrl
        : t.streamable
          ? `/api/soundcloud/stream/sc:${tid}`
          : "",
    preview_url: "",
    audio_source: "soundcloud-hls",
    source: "soundcloud",
    downloadUrls: [],
    image: scImage(t.artwork_url || user.avatar_url) || "/static/default-album.png",
    language: "",
    url: String(t.permalink_url || ""),
    mood: detectMood(String(name), ""),
  };
}

export async function scSearchTracks(query: string, limit = 10): Promise<TrackItem[]> {
  const key = `sc:search:${query.trim().toLowerCase()}:${limit}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;
  const d = await scGet("/search/tracks", { q: query, limit });
  const out = (Array.isArray(d.collection) ? d.collection : [])
    .map((r: AnyRec) => normScTrack(r))
    .filter((t): t is TrackItem => t !== null);
  cache.set(key, out);
  return out;
}

export async function scGetTrack(trackId: string): Promise<TrackItem | null> {
  const tid = String(trackId || "").replace(/^sc:/, "").trim();
  if (!/^\d+$/.test(tid)) return null;
  const key = `sc:track:${tid}`;
  const hit = cache.get(key) as TrackItem | undefined;
  if (hit !== undefined) return hit;
  const d = await scGet(`/tracks/${tid}`);
  const out = normScTrack(d);
  if (out) cache.set(key, out);
  return out;
}

export async function scResolve(url: string): Promise<AnyRec> {
  return scGet("/resolve", { url });
}

export async function scGetPlaylistTracks(playlistId: string): Promise<TrackItem[]> {
  const pid = String(playlistId || "").replace(/^sc:/, "").trim();
  const key = `sc:playlist:${pid}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;
  const d = /^\d+$/.test(pid) ? await scGet(`/playlists/${pid}`) : await scResolve(playlistId);
  if (!d || d.kind !== "playlist") return [];
  const items = Array.isArray(d.tracks) ? d.tracks : [];
  const resolved = await Promise.all(
    items.map(async (item: AnyRec) => {
      if (item && typeof item === "object" && item.title) return item;
      if (item && typeof item === "object" && item.id) {
        return scGet(`/tracks/${item.id}`).catch(() => null);
      }
      return null;
    })
  );
  const out = resolved
    .map((item) => normScTrack(item))
    .filter((t): t is TrackItem => t !== null);
  cache.set(key, out);
  return out;
}

export async function scGetArtist(artistId: string): Promise<AnyRec | null> {
  const aid = String(artistId || "").replace(/^sc:/, "").trim();
  if (!/^\d+$/.test(aid)) return null;
  const key = `sc:artist:${aid}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;
  const user = await scGet(`/users/${aid}`);
  let tracks: TrackItem[] = [];
  try {
    const d = await scGet(`/users/${aid}/tracks`, { limit: 10 });
    tracks = (Array.isArray(d.collection) ? d.collection : [])
      .map((r: AnyRec) => normScTrack(r))
      .filter((t): t is TrackItem => t !== null);
  } catch {
    tracks = [];
  }
  const out = {
    id: `sc:${aid}`,
    name: String(user.username || "Unknown Artist"),
    image: scImage(user.avatar_url) || "/static/default-album.png",
    follower_count: String(user.followers_count || 0),
    bio: String(user.description || ""),
    top_songs: tracks,
    top_albums: [],
    related_artists: [],
  };
  cache.set(key, out);
  return out;
}

export async function scGetStreamUrl(trackId: string): Promise<string | null> {
  const tid = String(trackId || "").replace(/^sc:/, "").trim();
  if (!/^\d+$/.test(tid)) return null;
  let d: AnyRec;
  try {
    d = await scGet(`/tracks/${tid}`);
  } catch {
    return null;
  }
  const transcodings: AnyRec[] = Array.isArray(d?.media?.transcodings)
    ? d.media.transcodings
    : [];
  const hls = transcodings.filter((t) =>
    String(t?.format?.mime_type || "").includes("mpegurl")
  );
  const ordered = [...hls, ...transcodings.filter((t) => !hls.includes(t))].slice(0, 2);
  const secret = String(d.secret_token || "");

  for (const t of ordered) {
    const endpoint = String(t?.url || "");
    if (!endpoint) continue;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const cid = await getScClientId();
        if (!cid) return null;
        const params: Record<string, string> = { client_id: cid };
        if (secret) params.secret_token = secret;
        const r = await cfGet(endpoint, { params, headers: SC_UA, timeoutMs: 12000 });
        if ((r.status === 401 || r.status === 403) && attempt === 0) {
          await getScClientId(true);
          continue;
        }
        if (!r.ok) continue;
        const json = (await r.json()) as AnyRec;
        if (json?.url) return String(json.url);
      } catch {
        if (attempt === 0) await sleep(500);
      }
    }
  }
  return null;
}

// =========================================================================
// Unified Link Resolver
// =========================================================================

function formatSingle(
  source: string,
  kind: string,
  track: TrackItem,
  url: string,
  audioKind: string,
  note = "",
  streamAvailable?: boolean
): AnyRec {
  const out: AnyRec = {
    source,
    type: kind,
    title: track.name,
    artist: track.artist,
    image: track.image,
    url,
    tracks: [track],
    audio_kind: audioKind,
    play_url: track.play_url,
    preview_url: track.preview_url || "",
    audio_source: track.audio_source || "",
    note,
  };
  if (streamAvailable !== undefined) out.stream_available = streamAvailable;
  if (source === "spotify") out.full_audio_endpoint = `/api/spotify/full-audio/${track.id}`;
  return out;
}

function formatCollection(
  source: string,
  kind: string,
  tracks: TrackItem[],
  url: string,
  title = "",
  artist = "",
  image = ""
): AnyRec {
  const kinds = new Set(tracks.map((t) => t.audio_source || "").filter(Boolean));
  let audioKind = "none";
  if (kinds.size === 1) {
    const only = [...kinds][0];
    audioKind = only.includes("preview") ? "preview" : "full";
  } else if (kinds.size > 1) {
    audioKind = "mixed";
  }
  return {
    source,
    type: kind,
    title,
    artist,
    image: image || tracks[0]?.image || "",
    url,
    tracks,
    track_count: tracks.length,
    audio_kind: audioKind,
    play_url: "",
    preview_url: "",
    audio_source: kinds.size === 1 ? [...kinds][0] : "",
    note:
      source === "apple"
        ? "Apple Music: 30s previews only — no free full audio."
        : source === "soundcloud"
          ? "SoundCloud: full audio via encrypted HLS (per-track /api/soundcloud/stream/<id>)."
          : "Spotify: 30s previews; full audio via /api/spotify/full-audio/<id>.",
  };
}

export async function resolveMusicUrl(url: string): Promise<AnyRec> {
  const parsed = parseMusicUrl(url);
  if (!parsed) {
    throw new InvalidUrlError(
      "Unsupported or invalid URL — expected an Apple Music, SoundCloud or Spotify track/album/playlist/artist link"
    );
  }
  const { source, kind, id } = parsed;

  if (source === "apple" && kind === "playlist") {
    throw new UnsupportedKindError(
      "Apple Music playlists are not in the free iTunes Search API — they need the official MusicKit API (paid Apple developer token). Track/album/artist links work."
    );
  }

  if (source === "spotify") {
    if (kind === "track") {
      const t = await spotifyGetTrackDetails(id);
      if (!t) throw new NotFoundError("Spotify track not found");
      return formatSingle(
        source,
        "track",
        t,
        url,
        "preview",
        "Spotify: 30s preview. Full audio via /api/spotify/full-audio/<id>."
      );
    }
    if (kind === "album") {
      const tracks = await spotifyGetAlbumTracks(id);
      if (tracks.length === 0) throw new NotFoundError("Spotify album not found");
      return formatCollection(
        source,
        "album",
        tracks,
        url,
        tracks[0].album || "Album",
        tracks[0].artist
      );
    }
    if (kind === "playlist") {
      const tracks = await spotifyGetPlaylistTracks(id);
      if (tracks.length === 0) throw new NotFoundError("Spotify playlist not found");
      return formatCollection(source, "playlist", tracks, url, "Spotify Playlist");
    }
    if (kind === "artist") {
      const ar = await spotifyGetArtistDetails(id);
      if (!ar) throw new NotFoundError("Spotify artist not found");
      return formatCollection(
        source,
        "artist",
        ar.top_songs || [],
        url,
        ar.name || "",
        ar.name || "",
        ar.image || ""
      );
    }
  }

  if (source === "apple") {
    if (kind === "track") {
      const t = await appleGetTrack(id);
      if (!t) throw new NotFoundError("Apple Music track not found");
      return formatSingle(
        source,
        "track",
        t,
        url,
        "preview",
        "Apple Music: 30s iTunes preview only — full audio needs a MusicKit developer token + subscription, no free endpoint returns it."
      );
    }
    if (kind === "album") {
      const tracks = await appleGetAlbumTracks(id);
      if (tracks.length === 0) throw new NotFoundError("Apple Music album not found");
      const info = await appleGetAlbumInfo(id).catch(() => null);
      return formatCollection(
        source,
        "album",
        tracks,
        url,
        info?.name || tracks[0].album || "",
        info?.artist || tracks[0].artist || "",
        info?.image || tracks[0].image || ""
      );
    }
    if (kind === "artist") {
      const ar = await appleGetArtist(id);
      if (!ar) throw new NotFoundError("Apple Music artist not found");
      return formatCollection(
        source,
        "artist",
        ar.top_songs || [],
        url,
        ar.name || "",
        ar.name || "",
        ar.image || ""
      );
    }
  }

  if (source === "soundcloud") {
    const ent = await scResolve(id);
    const realKind = String(ent?.kind || "");
    if (kind === "track" && realKind === "track") {
      const t = normScTrack(ent);
      if (!t) throw new NotFoundError("SoundCloud track not found");
      const streamOk = ent.streamable
        ? (await scGetStreamUrl(`sc:${ent.id}`)) !== null
        : false;
      return formatSingle(
        source,
        "track",
        t,
        url,
        "full",
        "SoundCloud: full audio via encrypted HLS.",
        streamOk
      );
    }
    if (kind === "playlist" && realKind === "playlist") {
      const tracks = await scGetPlaylistTracks(`sc:${ent.id}`);
      if (tracks.length === 0) throw new NotFoundError("SoundCloud playlist not found or empty");
      return formatCollection(
        source,
        "playlist",
        tracks,
        url,
        String(ent.title || ""),
        String(ent.user?.username || ""),
        scImage(ent.artwork_url)
      );
    }
    if (kind === "artist" && realKind === "user") {
      const ar = await scGetArtist(`sc:${ent.id}`);
      if (!ar) throw new NotFoundError("SoundCloud artist not found");
      return formatCollection(
        source,
        "artist",
        ar.top_songs || [],
        url,
        ar.name || "",
        ar.name || "",
        ar.image || ""
      );
    }
    throw new NotFoundError(
      `SoundCloud URL did not resolve as a ${kind} (got ${realKind || "nothing"})`
    );
  }

  throw new InvalidUrlError(`Unsupported source: ${source}`);
}
