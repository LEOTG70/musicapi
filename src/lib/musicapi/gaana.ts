import crypto from "node:crypto";
import { sleep, TtlCache } from "./cache";
import { cfGet } from "./cf-clearance";
import {
  cleanImageUrl,
  dedupeSongs,
  detectMood,
  rankSongs,
  type SearchAllResult,
  type SuggestItem,
  type TrackItem,
} from "./music-api";

type AnyRec = Record<string, any>;

const UA = {
  "User-Agent":
    "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:49.0) Gecko/20100101 Firefox/49.0",
};
const GAANA_BASE_URL = "https://gaana.com";
const REQUEST_TIMEOUT_MS = 12000;

const CURRENT_STREAM_KEY = Buffer.from("Z3kxdCNiQGpsKGIkd3RtZQ==", "base64");
const LEGACY_STREAM_KEY = Buffer.from("g@1n!(f1#r.0$)&%", "utf-8");
const LEGACY_STREAM_IV = Buffer.from("asd!@#!@#@!12312", "utf-8");

const PRELOADED_SCRIPT = /<script id="preloaded-state"[^>]*>([\s\S]*?)<\/script>/;
const PRELOADED_INLINE = "window.__PRELOADED_STATE__ = ";
const REGEX_BLOB = /> (\{[^<]*\}) </g;

const cache = new TtlCache<any>(180, 200);

const FETCH_MIN_GAP_MS = 2500;
let lastFetchAt = 0;
let throttleChain = Promise.resolve();

async function throttle(): Promise<void> {
  const prev = throttleChain;
  let release!: () => void;
  throttleChain = new Promise<void>((r) => {
    release = r;
  });
  await prev;
  try {
    const now = Date.now();
    const wait = FETCH_MIN_GAP_MS - (now - lastFetchAt);
    if (wait > 0) await sleep(wait);
    lastFetchAt = Date.now();
  } finally {
    release();
  }
}

export function gaanaAvailable(): boolean {
  return true;
}

async function fetchText(link: string): Promise<string> {
  await throttle();
  const r = await cfGet(link, { headers: UA, timeoutMs: REQUEST_TIMEOUT_MS });
  if (!r.ok) throw new Error(`Gaana HTTP ${r.status}`);
  return r.text();
}

function extractBalancedJson(raw: string): AnyRec | null {
  const start = raw.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(raw.slice(start, i + 1)) as AnyRec;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function getPreloadedState(response: string): AnyRec | null {
  if (!response) return null;
  const m = PRELOADED_SCRIPT.exec(response);
  if (m && m[1]) {
    try {
      return JSON.parse(m[1]) as AnyRec;
    } catch {
      // fall through to inline assignment
    }
  }
  const idx = response.indexOf(PRELOADED_INLINE);
  if (idx !== -1) {
    return extractBalancedJson(response.slice(idx + PRELOADED_INLINE.length).trimStart());
  }
  return null;
}

function buildGaanaUrl(kind: string, value: string): string {
  const v = String(value || "").trim();
  if (!v) throw new Error("A URL or seokey is required");
  if (v.startsWith("http://") || v.startsWith("https://")) return v;
  const normalizedKind = kind === "lyrics" ? "song" : kind;
  return `${GAANA_BASE_URL}/${normalizedKind}/${v.replace(/^\/+|\/+$/g, "")}`;
}

function padBase64(b64: string): string {
  const rem = b64.length % 4;
  return rem === 0 ? b64 : b64 + "=".repeat(4 - rem);
}

function decryptCurrentLink(message: string): string {
  const ivPos = Number.parseInt(message[0], 10);
  if (!Number.isFinite(ivPos)) throw new Error("Invalid IV offset");
  const iv = Buffer.from(message.slice(ivPos, ivPos + 16), "utf-8");
  const cipherText = Buffer.from(padBase64(message.slice(ivPos + 16)), "base64");
  const decipher = crypto.createDecipheriv("aes-128-cbc", CURRENT_STREAM_KEY, iv);
  decipher.setAutoPadding(true);
  return Buffer.concat([decipher.update(cipherText), decipher.final()]).toString("utf-8");
}

function decryptLegacyLink(message: string): string {
  const cipherText = Buffer.from(padBase64(message), "base64");
  const decipher = crypto.createDecipheriv("aes-128-cbc", LEGACY_STREAM_KEY, LEGACY_STREAM_IV);
  decipher.setAutoPadding(true);
  return Buffer.concat([decipher.update(cipherText), decipher.final()]).toString("utf-8");
}

export function decryptGaanaLink(message: string | undefined | null): string | null {
  if (!message) return null;
  try {
    return decryptCurrentLink(message);
  } catch {
    try {
      return decryptLegacyLink(message);
    } catch {
      return null;
    }
  }
}

function selectStream(streams: unknown): [string, string | null] {
  if (!streams || typeof streams !== "object") return ["", null];
  const map = streams as AnyRec;
  let firstBitrate = "";
  for (const quality of ["extreme", "high", "medium", "normal", "auto"]) {
    let stream = map[quality];
    if (Array.isArray(stream)) stream = stream[0] ?? null;
    if (!stream || typeof stream !== "object") continue;
    const bitrate = String(stream.bitRate || stream.bitrate || "");
    if (bitrate && !firstBitrate) firstBitrate = bitrate;
    const message = stream.message;
    if (!message || typeof message !== "string") continue;
    const link = decryptGaanaLink(message);
    if (link) return [bitrate, link];
  }
  return [firstBitrate, null];
}

function parsePlayCount(raw: unknown): number {
  if (typeof raw === "number") return Math.trunc(raw);
  const s = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replaceAll("+", "")
    .replaceAll(",", "");
  if (!s) return 0;
  if (s.endsWith("M")) return Math.trunc(Number.parseFloat(s.slice(0, -1)) * 1_000_000) || 0;
  if (s.endsWith("K")) return Math.trunc(Number.parseFloat(s.slice(0, -1)) * 1_000) || 0;
  return Math.trunc(Number.parseFloat(s)) || 0;
}

function artistNames(artist: unknown): string {
  if (Array.isArray(artist)) {
    return artist
      .map((item) => (typeof item === "string" ? item : item?.name || ""))
      .filter(Boolean)
      .join(", ");
  }
  if (typeof artist === "string") {
    return artist
      .split(",")
      .map((chunk) => chunk.split("#")[0].trim())
      .filter(Boolean)
      .join(", ");
  }
  return "";
}

function artistSeokey(artist: unknown): string {
  if (Array.isArray(artist)) {
    for (const item of artist) {
      if (item && typeof item === "object" && item.seokey) return String(item.seokey);
    }
  }
  return "";
}

function formatDuration(duration: unknown): string {
  const n = Number.parseFloat(String(duration ?? ""));
  return Number.isFinite(n) ? String(Math.trunc(n)) : String(duration ?? "");
}

function trackToSong(track: unknown, withStream = false): TrackItem | null {
  if (!track || typeof track !== "object") return null;
  const t = track as AnyRec;
  const seokey = t.seokey || "";
  const name = t.track_title || t.title || t.name || "";
  if (!seokey || !name) return null;
  const artist = artistNames(t.artist);
  const album = t.album_title || t.albumtitle || t.album || "";
  const albumSeokey = t.albumseokey || "";
  const aSeo = artistSeokey(t.artist);
  const rawImg = String(t.artwork_large || t.artwork_web || t.artwork || t.atw || "");
  const image = rawImg ? rawImg.replaceAll("175x175", "640x640") : "";
  let playUrl = "";
  let bitrate = String(t.bitrate || "");
  if (withStream) {
    const [br, link] = selectStream(t.urls || t.path);
    bitrate = br;
    playUrl = link || "";
  }
  const rd = String(t.release_date || t.released || "");
  return {
    id: `ga:${seokey}`,
    name: String(name),
    artist: String(artist || "Unknown Artist"),
    album: String(album),
    albumId: albumSeokey ? `ga:${albumSeokey}` : "",
    artistId: aSeo ? `ga:${aSeo}` : "",
    duration: formatDuration(t.duration),
    year: rd ? rd.slice(0, 4) : "",
    playCount: parsePlayCount(t.play_ct),
    play_url: playUrl,
    preview_url: "",
    audio_source: playUrl ? "gaana-hls" : "gaana",
    source: "gaana",
    downloadUrls: [],
    image: cleanImageUrl(image),
    language: String(t.language || ""),
    url: `https://gaana.com/song/${seokey}`,
    mood: detectMood(String(name), String(album)),
    bitrate,
  };
}

function tracksFromState(state: AnyRec | null, withStream: boolean): TrackItem[] {
  const songState = state?.song || {};
  for (const section of ["songDetail", "songInfo", "albumSongs"]) {
    const tracks = songState?.[section]?.tracks;
    if (!Array.isArray(tracks) || tracks.length === 0) continue;
    const out: TrackItem[] = [];
    const seen = new Set<string>();
    for (const tr of tracks) {
      if (!tr || typeof tr !== "object") continue;
      const key = String(tr.track_id || tr.seokey || tr.track_title || "");
      if (seen.has(key)) continue;
      seen.add(key);
      const song = trackToSong(tr, withStream);
      if (song) out.push(song);
    }
    if (out.length > 0) return out;
  }
  return [];
}

function songFromRegexBlobs(response: string, fallbackLink: string): AnyRec[] {
  const seenRaw = new Set<string>();
  const out: AnyRec[] = [];
  for (const match of response.matchAll(REGEX_BLOB)) {
    const raw = match[1];
    if (!raw || seenRaw.has(raw)) continue;
    seenRaw.add(raw);
    try {
      const js = JSON.parse(raw) as AnyRec;
      const [bitrate, playable] = selectStream(js.path);
      out.push({
        title: js.title || "",
        album: js.albumtitle || "",
        thumb: String(js.albumartwork_large || "").replaceAll("175x175", "640x640"),
        language: js.language || "",
        gaana_url: js.share_url || fallbackLink,
        duration: js.duration || "",
        artist: artistNames(js.artist),
        released: js.release_date || "",
        bitrate,
        link: playable,
      });
    } catch {
      continue;
    }
  }
  return out;
}

function gaId(raw: string): string {
  let s = String(raw || "").trim();
  if (s.startsWith("ga:")) s = s.slice(3);
  if (s.startsWith("http://") || s.startsWith("https://")) {
    s = s.replace(/\/+$/, "").split("/").pop() || "";
  }
  return s;
}

function normalizeSearchItem(item: AnyRec): AnyRec {
  const itemType = String(item.ty || item.type || "");
  const seokey = String(item.seo || item.seokey || "");
  const map: Record<string, string> = {
    Track: "song",
    Song: "song",
    Album: "album",
    Artist: "artist",
    Playlist: "playlist",
    Podcast: "podcast",
  };
  const urlType = map[itemType] || (itemType || "item").toLowerCase();
  return {
    type: urlType,
    id: String(item.iid || item.id || ""),
    title: String(item.ti || item.title || item.name || ""),
    subtitle: String(item.sti || item.subtitle || ""),
    artist: String(item.sti || ""),
    language: item.language || (Array.isArray(item.lang) ? item.lang.join(", ") : ""),
    thumb: String(item.aw || item.artwork || ""),
    gaana_url: seokey ? `${GAANA_BASE_URL}/${urlType}/${seokey}` : "",
    seokey,
    tags: item.tags || [],
  };
}

async function gaSearch(
  query: string,
  itemType = "all",
  limit?: number
): Promise<{ status: boolean; query: string; results: AnyRec[] }> {
  const link = `${GAANA_BASE_URL}/search/${encodeURIComponent(query.trim())}`;
  let groups: AnyRec[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const state = getPreloadedState(await fetchText(link));
      groups = state?.search?.searchAll?.data?.gr || [];
      if (groups.length > 0) break;
    } catch {
      break;
    }
    await sleep(1000 * (attempt + 1));
  }
  const requested = itemType.trim().toLowerCase();
  const results: AnyRec[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const item of group?.gd || []) {
      if (!item || typeof item !== "object") continue;
      const result = normalizeSearchItem(item);
      if (requested !== "all" && requested !== "" && requested !== result.type.toLowerCase()) {
        continue;
      }
      const key = `${result.type}:${result.id}:${result.seokey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(result);
      if (limit !== undefined && results.length >= limit) {
        return { status: true, query, results };
      }
    }
  }
  return { status: true, query, results };
}

function normSearchTrack(item: AnyRec): TrackItem | null {
  if (!item || item.type !== "song" || !item.seokey) return null;
  return {
    id: `ga:${item.seokey}`,
    name: String(item.title || ""),
    artist: String(item.artist || item.subtitle || "Unknown Artist"),
    album: "",
    albumId: "",
    artistId: "",
    duration: "",
    year: "",
    playCount: 0,
    play_url: "",
    preview_url: "",
    audio_source: "gaana",
    source: "gaana",
    downloadUrls: [],
    image: cleanImageUrl(item.thumb),
    language: String(item.language || ""),
    url: item.gaana_url || `https://gaana.com/song/${item.seokey}`,
    mood: detectMood(String(item.title || ""), ""),
  };
}

function normSearchEntity(item: AnyRec, kind: string): AnyRec {
  return {
    id: `ga:${item.seokey}`,
    name: String(item.title || "Unknown"),
    artist: String(item.artist || item.subtitle || ""),
    image: cleanImageUrl(item.thumb),
    year: "",
    type: kind,
    source: "gaana",
  };
}

export async function gaanaGetTrackDetails(trackId: string): Promise<TrackItem | null> {
  const seokey = gaId(trackId);
  if (!seokey) return null;
  const key = `ga:track:${seokey}`;
  const hit = cache.get(key) as TrackItem | undefined;
  if (hit !== undefined) return hit;

  try {
    const link = buildGaanaUrl("song", seokey);
    const response = await fetchText(link);
    const state = getPreloadedState(response);
    let out: TrackItem | null = null;
    if (state) {
      const songs = tracksFromState(state, true);
      if (songs.length > 0) out = songs[0];
    }
    if (!out) {
      const blobs = songFromRegexBlobs(response, link);
      if (blobs.length > 0) {
        const raw = blobs[0];
        const seo =
          String(raw.gaana_url || "")
            .replace(/\/+$/, "")
            .split("/")
            .pop() || seokey;
        out = {
          id: `ga:${seo}`,
          name: String(raw.title || ""),
          artist: String(raw.artist || "Unknown Artist"),
          album: String(raw.album || ""),
          albumId: "",
          artistId: "",
          duration: formatDuration(raw.duration),
          year: String(raw.released || "").slice(0, 4),
          playCount: 0,
          play_url: String(raw.link || ""),
          preview_url: "",
          audio_source: raw.link ? "gaana-hls" : "gaana",
          source: "gaana",
          downloadUrls: [],
          image: cleanImageUrl(raw.thumb),
          language: String(raw.language || ""),
          url: raw.gaana_url || link,
          mood: detectMood(String(raw.title || ""), String(raw.album || "")),
          bitrate: String(raw.bitrate || ""),
        };
      }
    }
    if (out) cache.set(key, out);
    return out;
  } catch {
    return null;
  }
}

export async function gaanaSearchTracks(query: string, limit = 10): Promise<TrackItem[]> {
  const key = `ga:tracks:${query.trim().toLowerCase()}:${limit}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;
  try {
    const payload = await gaSearch(query, "song", limit);
    const out = rankSongs(
      dedupeSongs(
        payload.results
          .map(normSearchTrack)
          .filter((t): t is TrackItem => t !== null)
      ),
      query
    ).slice(0, limit);
    if (out.length > 0) {
      const detail = await gaanaGetTrackDetails(out[0].id).catch(() => null);
      if (detail) out[0] = detail;
      cache.set(key, out);
    }
    return out;
  } catch {
    return [];
  }
}

export async function gaanaSearchAlbums(query: string, limit = 6): Promise<AnyRec[]> {
  try {
    const payload = await gaSearch(query, "album", limit);
    return payload.results.filter((i) => i.seokey).map((i) => normSearchEntity(i, "album"));
  } catch {
    return [];
  }
}

export async function gaanaSearchArtists(query: string, limit = 6): Promise<AnyRec[]> {
  try {
    const payload = await gaSearch(query, "artist", limit);
    return payload.results.filter((i) => i.seokey).map((i) => normSearchEntity(i, "artist"));
  } catch {
    return [];
  }
}

export async function gaanaSearchAll(query: string): Promise<SearchAllResult> {
  const key = `ga:all:${query.trim().toLowerCase()}`;
  const hit = cache.get(key) as SearchAllResult | undefined;
  if (hit !== undefined) return hit;

  let items: AnyRec[] = [];
  try {
    items = (await gaSearch(query, "all")).results;
  } catch {
    items = [];
  }
  const tracks = rankSongs(
    dedupeSongs(items.map(normSearchTrack).filter((t): t is TrackItem => t !== null)),
    query
  );
  if (tracks.length > 0) {
    const detail = await gaanaGetTrackDetails(tracks[0].id).catch(() => null);
    if (detail) tracks[0] = detail;
  }
  const albums = items
    .filter((i) => i.type === "album" && i.seokey)
    .map((i) => normSearchEntity(i, "album"))
    .slice(0, 6);
  const playlists = items
    .filter((i) => i.type === "playlist" && i.seokey)
    .map((i) => normSearchEntity(i, "playlist"))
    .slice(0, 6);
  const artists = items
    .filter((i) => i.type === "artist" && i.seokey)
    .map((i) => normSearchEntity(i, "artist"))
    .slice(0, 6);

  const topQuery: AnyRec[] = [];
  if (tracks.length > 0) topQuery.push({ ...tracks[0], type: "song" });
  else if (artists.length > 0) topQuery.push({ ...artists[0], type: "artist", description: "Artist" });

  const sections = { topQuery, songs: tracks, albums, artists, playlists };
  const result: SearchAllResult = {
    songs: tracks,
    albums,
    playlists,
    artists,
    topQuery,
    sectionsOrder: (["topQuery", "songs", "albums", "artists", "playlists"] as const).filter(
      (k) => sections[k].length > 0
    ),
  };
  if (tracks.length || albums.length || playlists.length || artists.length) {
    cache.set(key, result);
  }
  return result;
}

export async function gaanaSuggestItems(query: string, limit = 7): Promise<SuggestItem[]> {
  try {
    const res = await gaanaSearchAll(query);
    const out: SuggestItem[] = [];
    for (const t of res.songs.slice(0, 3)) {
      out.push({ title: t.name, type: "song", artist: t.artist, image: t.image, id: t.id });
    }
    for (const a of res.artists.slice(0, 2)) {
      out.push({ title: a.name, type: "artist", artist: "", image: a.image, id: a.id });
    }
    for (const a of res.albums.slice(0, 1)) {
      out.push({ title: a.name, type: "album", artist: a.artist || "", image: a.image, id: a.id });
    }
    for (const p of res.playlists.slice(0, 1)) {
      out.push({ title: p.name, type: "playlist", artist: "", image: p.image, id: p.id });
    }
    const seen = new Set<string>();
    return out
      .filter((it) => {
        const k = `${it.title.toLowerCase()}::${it.type}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function gaanaGetAlbumTracks(albumId: string): Promise<TrackItem[]> {
  const seokey = gaId(albumId);
  if (!seokey) return [];
  const key = `ga:album:${seokey}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;

  try {
    const state = getPreloadedState(await fetchText(buildGaanaUrl("album", seokey)));
    if (state) {
      for (const section of [state.album?.albumDetail, state.song?.albumSongs]) {
        const tracks = section?.tracks;
        if (!Array.isArray(tracks) || tracks.length === 0) continue;
        const songs: TrackItem[] = [];
        const seen = new Set<string>();
        for (const tr of tracks) {
          if (!tr || typeof tr !== "object") continue;
          const k = String(tr.track_id || tr.seokey || tr.track_title || "");
          if (seen.has(k)) continue;
          seen.add(k);
          const s = trackToSong(tr, true);
          if (s) songs.push(s);
        }
        if (songs.length > 0) {
          cache.set(key, songs);
          return songs;
        }
      }
      const fallback = tracksFromState(state, true);
      if (fallback.length > 0) {
        cache.set(key, fallback);
        return fallback;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export async function gaanaGetPlaylistTracks(playlistId: string): Promise<TrackItem[]> {
  const seokey = gaId(playlistId);
  if (!seokey) return [];
  const key = `ga:playlist:${seokey}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;

  try {
    const state = getPreloadedState(await fetchText(buildGaanaUrl("playlist", seokey)));
    const tracks = state?.playlist?.playlistDetail?.tracks;
    if (Array.isArray(tracks)) {
      const out: TrackItem[] = [];
      const seen = new Set<string>();
      for (const tr of tracks) {
        if (!tr || typeof tr !== "object") continue;
        const k = String(tr.track_id || tr.seokey || tr.track_title || "");
        if (seen.has(k)) continue;
        seen.add(k);
        const s = trackToSong(tr, true);
        if (s) out.push(s);
      }
      if (out.length > 0) cache.set(key, out);
      return out;
    }
  } catch {
    // ignore
  }
  return [];
}

export async function gaanaGetArtistDetails(artistId: string): Promise<AnyRec | null> {
  const seokey = gaId(artistId);
  if (!seokey) return null;
  const key = `ga:artist:${seokey}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;

  try {
    const state = getPreloadedState(await fetchText(buildGaanaUrl("artist", seokey)));
    const artist = state?.artist?.artistDetail?.artist;
    if (!artist || typeof artist !== "object") return null;
    const name = String(artist.name || "Unknown Artist");
    const image = cleanImageUrl(artist.atw || artist.artwork || "");
    const firstToken = name.split(/\s+/)[0] || name;

    let topSongs = await gaanaSearchTracks(name, 10);
    if (topSongs.length === 0 && firstToken !== name) {
      topSongs = await gaanaSearchTracks(firstToken, 10);
    }
    let topAlbums = await gaanaSearchAlbums(name, 10);
    if (topAlbums.length === 0 && firstToken !== name) {
      topAlbums = await gaanaSearchAlbums(firstToken, 10);
    }
    let related = await gaanaSearchArtists(name, 6);
    if (related.length === 0 && firstToken !== name) {
      related = await gaanaSearchArtists(firstToken, 6);
    }
    related = related.filter((a) => a.id !== `ga:${seokey}`);

    const out = {
      id: `ga:${seokey}`,
      name,
      image,
      follower_count: "",
      bio: String(artist.desc || ""),
      top_songs: topSongs,
      top_albums: topAlbums,
      related_artists: related,
    };
    if (topSongs.length || topAlbums.length) cache.set(key, out);
    return out;
  } catch {
    return null;
  }
}

export async function gaanaGetRecommendations(trackId: string, limit = 20): Promise<TrackItem[]> {
  const seed = await gaanaGetTrackDetails(trackId);
  if (!seed) return [];
  const out: TrackItem[] = [];
  const seen = new Set<string>([seed.id]);
  const artist = seed.artist.split(",")[0].trim();
  if (artist) {
    for (const t of await gaanaSearchTracks(`${artist} songs`, 10)) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
    }
  }
  if (out.length < 6) {
    for (const t of await gaanaSearchTracks(seed.album || seed.name, 10)) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
    }
  }
  return out.slice(0, limit);
}

export async function gaanaGetStreamInfo(trackId: string): Promise<AnyRec | null> {
  const track = await gaanaGetTrackDetails(trackId);
  if (!track) return null;
  const link = track.play_url || "";
  return {
    status: true,
    available: Boolean(link),
    title: track.name,
    bitrate: track.bitrate || "",
    link: link || null,
    stream: link || null,
    stream_url: link || null,
    audio_url: link || null,
    hls_url: link || null,
    format: link ? "hls" : null,
    gaana_url: track.url,
    note: link
      ? null
      : "Gaana did not expose a decryptable stream link for this request.",
  };
}
