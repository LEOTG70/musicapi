import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fetchWithTimeout, sleep, TtlCache } from "./cache";
import {
  cleanImageUrl,
  dedupeSongs,
  detectMood,
  rankSongs,
  searchTracks as jsSearchTracks,
  type SearchAllResult,
  type SuggestItem,
  type TrackItem,
} from "./music-api";

const execFileAsync = promisify(execFile);

type AnyRec = Record<string, any>;

const UA = {
  "User-Agent": "MusicAPI/3.6.0 (Spotify source; spotifyscraper/embed)",
};
const SP_ID_RE = /^[A-Za-z0-9]{22}$/;
const NEXT_DATA_RE =
  /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/;

const cache = new TtlCache<any>(180, 200);

export const SPOTIFY_CHARTS = [
  { key: "top-50-global", name: "Top 50 - Global", playlist_id: "37i9dQZEVXbMDoHDwVN2tF" },
  { key: "top-50-usa", name: "Top 50 - USA", playlist_id: "37i9dQZEVXbLRQDuF5jeBp" },
  {
    key: "top-songs-global",
    name: "Top Songs - Global",
    playlist_id: "37i9dQZEVXbNG2KDcFcKOF",
  },
  { key: "todays-top-hits", name: "Today's Top Hits", playlist_id: "37i9dQZF1DXcBWIGoYBM5M" },
];

export function spotifyAvailable(): boolean {
  return true;
}

export function extractSpotifyId(raw: string): string {
  let s = String(raw || "").trim();
  if (s.startsWith("sp:")) s = s.slice(3);
  if (s.startsWith("spotify:")) s = s.split(":").pop() || "";
  return SP_ID_RE.test(s) ? s : "";
}

function largestImage(images: unknown): string {
  if (!Array.isArray(images)) return "";
  let best = "";
  let bestW = 0;
  for (const img of images) {
    if (!img || typeof img !== "object") continue;
    const url = String((img as AnyRec).url || "");
    const w = Number((img as AnyRec).width || (img as AnyRec).maxWidth || 0) || 0;
    if (url && w >= bestW) {
      best = url;
      bestW = w;
    }
  }
  return best ? cleanImageUrl(best) : "";
}

function normTrack(t: unknown, albumName = "", fallbackImage = ""): TrackItem | null {
  if (!t || typeof t !== "object") return null;
  const rec = t as AnyRec;
  const uriPart = typeof rec.uri === "string" ? rec.uri.split(":").pop() || "" : "";
  const sid = uriPart || String(rec.id || "");
  const name = String(rec.title || rec.name || "");
  if (!sid || !name) return null;

  let artist = String(rec.subtitle || "").replaceAll("\u00a0", ", ");
  let artistId = "";
  if (Array.isArray(rec.artists) && rec.artists.length > 0) {
    artist = rec.artists
      .filter((a: AnyRec) => a?.name)
      .map((a: AnyRec) => String(a.name))
      .join(", ");
    const first = rec.artists[0];
    const firstUri = typeof first?.uri === "string" ? first.uri.split(":").pop() || "" : "";
    const aid = first?.id || firstUri;
    if (aid) artistId = `sp:${aid}`;
  }

  const albumObj = rec.album && typeof rec.album === "object" ? rec.album : null;
  const album = albumName || String(albumObj?.name || "");
  const albumId = albumObj?.id ? `sp:${albumObj.id}` : "";
  const preview = String(rec.audioPreview?.url || rec.preview_url || "");
  const durationMs = Number(rec.duration ?? rec.duration_ms ?? 0) || 0;
  const image =
    largestImage(rec.visualIdentity?.image) ||
    largestImage(rec.coverArt?.sources) ||
    largestImage(rec.images) ||
    largestImage(albumObj?.images) ||
    fallbackImage ||
    "/static/default-album.png";
  const rd = String(rec.releaseDate?.isoString || rec.release_date || albumObj?.release_date || "");
  const year = rd ? rd.slice(0, 4) : "";
  const playCount = Number(rec.play_count ?? 0) || 0;

  return {
    id: `sp:${sid}`,
    name,
    artist: artist || "Unknown Artist",
    album,
    albumId,
    artistId,
    duration: durationMs ? String(Math.floor(durationMs / 1000)) : "",
    year,
    playCount,
    play_url: "",
    preview_url: preview,
    audio_source: "spotify-preview",
    source: "spotify",
    downloadUrls: [],
    image,
    language: "",
    url: `https://open.spotify.com/track/${sid}`,
    mood: detectMood(name, album),
  };
}

async function fetchEmbedData(
  kind: "track" | "album" | "playlist" | "artist",
  sid: string
): Promise<AnyRec> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchWithTimeout(`https://open.spotify.com/embed/${kind}/${sid}`, {
        headers: UA,
        timeoutMs: 12000,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const html = await r.text();
      const m = NEXT_DATA_RE.exec(html);
      if (!m || !m[1]) throw new Error("embed page has no __NEXT_DATA__");
      const data = JSON.parse(m[1]) as AnyRec;
      const state = data?.props?.pageProps?.state;
      if (!state || typeof state !== "object" || !("data" in state)) {
        throw new Error("embed page has no usable state");
      }
      return state.data as AnyRec;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await sleep(600);
    }
  }
  throw new Error(`embed fetch failed for ${kind}/${sid}: ${String(lastErr)}`);
}

async function fetchEmbedTracks(
  kind: "track" | "album" | "playlist" | "artist",
  sid: string
): Promise<{ entity: AnyRec; tracks: TrackItem[] }> {
  const data = await fetchEmbedData(kind, sid);
  const entity = (data?.entity as AnyRec) || {};
  const albumName = kind === "album" ? String(entity.name || "") : "";
  const cover =
    largestImage(entity.visualIdentity?.image) ||
    largestImage(entity.coverArt?.sources) ||
    largestImage(entity.images);
  const rawList = Array.isArray(entity.trackList) ? entity.trackList : [];
  const tracks = rawList
    .map((item: AnyRec) => normTrack(item, albumName, cover))
    .filter((t: TrackItem | null): t is TrackItem => t !== null);
  return { entity, tracks };
}

export async function spotifyGetTrackDetails(trackId: string): Promise<TrackItem | null> {
  const sid = extractSpotifyId(trackId);
  if (!sid) return null;
  const key = `sp:track:${sid}`;
  const hit = cache.get(key) as TrackItem | undefined;
  if (hit !== undefined) return hit;

  try {
    const { entity } = await fetchEmbedTracks("track", sid);
    const out = normTrack(entity);
    if (out) cache.set(key, out);
    return out;
  } catch {
    return null;
  }
}

export async function spotifyGetAlbumTracks(albumId: string): Promise<TrackItem[]> {
  const sid = extractSpotifyId(albumId);
  if (!sid) return [];
  const key = `sp:album:${sid}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;

  try {
    const { tracks } = await fetchEmbedTracks("album", sid);
    cache.set(key, tracks);
    return tracks;
  } catch {
    return [];
  }
}

export async function spotifyGetPlaylist(playlistId: string): Promise<{
  name: string;
  image: string;
  description: string;
  songs: TrackItem[];
}> {
  const sid = extractSpotifyId(playlistId);
  if (!sid) return { name: "", image: "", description: "", songs: [] };
  const key = `sp:playlistmeta:${sid}`;
  const hit = cache.get(key) as
    | { name: string; image: string; description: string; songs: TrackItem[] }
    | undefined;
  if (hit !== undefined) return hit;

  try {
    const { entity, tracks } = await fetchEmbedTracks("playlist", sid);
    const rawImages = entity.visualIdentity?.image || entity.coverArt?.sources || entity.images || entity.image;
    const image =
      typeof rawImages === "string"
        ? cleanImageUrl(rawImages)
        : largestImage(rawImages);
    const res = {
      name: String(entity.name || entity.title || ""),
      image,
      description: String(entity.description || ""),
      songs: tracks,
    };
    if (tracks.length > 0) cache.set(key, res);
    return res;
  } catch {
    return { name: "", image: "", description: "", songs: [] };
  }
}

export async function spotifyGetPlaylistTracks(playlistId: string): Promise<TrackItem[]> {
  const pl = await spotifyGetPlaylist(playlistId);
  return pl.songs;
}

export async function spotifyGetArtistDetails(artistId: string): Promise<AnyRec | null> {
  const sid = extractSpotifyId(artistId);
  if (!sid) return null;
  const key = `sp:artist:${sid}`;
  const hit = cache.get(key) as AnyRec | undefined;
  if (hit !== undefined) return hit;

  try {
    const { entity, tracks } = await fetchEmbedTracks("artist", sid);
    const out = {
      id: `sp:${sid}`,
      name: String(entity.name || "Unknown Artist"),
      image:
        largestImage(entity.visualIdentity?.image) ||
        largestImage(entity.coverArt?.sources) ||
        "/static/default-album.png",
      follower_count: "",
      bio: "",
      top_songs: tracks,
      top_albums: [],
      related_artists: [],
    };
    cache.set(key, out);
    return out;
  } catch {
    return null;
  }
}

export async function spotifyGetCharts(): Promise<AnyRec[]> {
  const hit = cache.get("sp:charts") as AnyRec[] | undefined;
  if (hit !== undefined) return hit;

  const out = await Promise.all(
    SPOTIFY_CHARTS.map(async (c) => {
      let image = "";
      try {
        const pl = await spotifyGetPlaylist(c.playlist_id);
        image = pl.image || pl.songs[0]?.image || "";
      } catch {
        image = "";
      }
      return {
        key: c.key,
        name: c.name,
        id: `sp:${c.playlist_id}`,
        playlist_id: c.playlist_id,
        type: "playlist",
        source: "spotify",
        image,
      };
    })
  );
  cache.set("sp:charts", out);
  return out;
}

// Optional Spotify anonymous web token (works when configured or available)
let anonToken: { token: string; expiresAt: number } | null = null;

async function getSpotifyWebToken(): Promise<string | null> {
  if (anonToken && Date.now() < anonToken.expiresAt - 10000) {
    return anonToken.token;
  }
  const clientId = (process.env.SPOTIFY_CLIENT_ID || "").trim();
  const clientSecret = (process.env.SPOTIFY_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;

  try {
    const creds = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const r = await fetchWithTimeout("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${creds}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      timeoutMs: 8000,
    });
    if (!r.ok) return null;
    const data = (await r.json()) as AnyRec;
    if (data.access_token) {
      anonToken = {
        token: String(data.access_token),
        expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      };
      return anonToken.token;
    }
  } catch {
    return null;
  }
  return null;
}

async function searchViaSpotifyApi(query: string, limit = 10): Promise<AnyRec | null> {
  const token = await getSpotifyWebToken();
  if (!token) return null;
  try {
    const r = await fetchWithTimeout("https://api.spotify.com/v1/search", {
      params: { q: query, type: "track,album,playlist,artist", limit },
      headers: { Authorization: `Bearer ${token}`, ...UA },
      timeoutMs: 8000,
    });
    if (!r.ok) return null;
    return (await r.json()) as AnyRec;
  } catch {
    return null;
  }
}

export async function spotifySearchTracks(query: string, limit = 10): Promise<TrackItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const key = `sp:tracks:${trimmed.toLowerCase()}:${limit}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;

  const data = await searchViaSpotifyApi(trimmed, limit);
  const items = Array.isArray(data?.tracks?.items) ? data.tracks.items : [];
  const out = items
    .map((t: AnyRec) => normTrack(t))
    .filter((t: TrackItem | null): t is TrackItem => t !== null)
    .slice(0, limit);
  if (out.length > 0 && !out[0].preview_url) {
    const detail = await spotifyGetTrackDetails(out[0].id).catch(() => null);
    if (detail) out[0] = detail;
  }
  if (out.length > 0) cache.set(key, out);
  return out;
}

export async function spotifySearchAll(query: string): Promise<SearchAllResult> {
  const trimmed = query.trim();
  const empty: SearchAllResult = {
    songs: [],
    albums: [],
    playlists: [],
    artists: [],
    topQuery: [],
    sectionsOrder: [],
  };
  if (!trimmed) return empty;
  const key = `sp:all:${trimmed.toLowerCase()}`;
  const hit = cache.get(key) as SearchAllResult | undefined;
  if (hit !== undefined) return hit;

  const data = await searchViaSpotifyApi(trimmed, 10);
  if (!data) return empty;

  const rawTracks: TrackItem[] = (Array.isArray(data.tracks?.items) ? data.tracks.items : [])
    .map((t: AnyRec) => normTrack(t))
    .filter((t: TrackItem | null): t is TrackItem => t !== null);
  const tracks: TrackItem[] = rankSongs(dedupeSongs(rawTracks), trimmed);
  if (tracks.length > 0 && !tracks[0].preview_url) {
    const detail = await spotifyGetTrackDetails(tracks[0].id).catch(() => null);
    if (detail) tracks[0] = detail;
  }
  const albums = (Array.isArray(data.albums?.items) ? data.albums.items : [])
    .filter((a: AnyRec) => a?.id)
    .map((a: AnyRec) => ({
      id: `sp:${a.id}`,
      name: String(a.name || "Unknown Album"),
      artist:
        (Array.isArray(a.artists) ? a.artists.map((x: AnyRec) => x?.name).filter(Boolean).join(", ") : "") ||
        "Various Artists",
      image: largestImage(a.images),
      year: String(a.release_date || "").slice(0, 4),
      type: "album",
      source: "spotify",
    }))
    .slice(0, 6);
  const playlists = (Array.isArray(data.playlists?.items) ? data.playlists.items : [])
    .filter((p: AnyRec) => p?.id)
    .map((p: AnyRec) => ({
      id: `sp:${p.id}`,
      name: String(p.name || "Unknown Playlist"),
      description: String(p.description || "Playlist"),
      image: largestImage(p.images),
      type: "playlist",
      source: "spotify",
    }))
    .slice(0, 6);
  const artists = (Array.isArray(data.artists?.items) ? data.artists.items : [])
    .filter((a: AnyRec) => a?.id)
    .map((a: AnyRec) => ({
      id: `sp:${a.id}`,
      name: String(a.name || "Unknown Artist"),
      image: largestImage(a.images),
      type: "artist",
      source: "spotify",
    }))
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

export async function spotifySuggestItems(query: string, limit = 7): Promise<SuggestItem[]> {
  try {
    const res = await spotifySearchAll(query);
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
    return out.slice(0, limit);
  } catch {
    return [];
  }
}

export async function spotifyGetRecommendations(
  trackId: string,
  limit = 20
): Promise<TrackItem[]> {
  const seed = await spotifyGetTrackDetails(trackId);
  if (!seed) return [];
  const primaryArtist = seed.artist.split(",")[0].trim();
  if (!primaryArtist) return [];
  const spMatches = await spotifySearchTracks(`${primaryArtist} songs`, limit);
  if (spMatches.length > 0) {
    return spMatches.filter((t) => t.id !== seed.id).slice(0, limit);
  }
  return (await jsSearchTracks(`${primaryArtist} songs`, 0, limit)).slice(0, limit);
}

function normTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/feat\.?|ft\.?|featuring/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function spotifyGetFullAudioUrl(
  trackId: string
): Promise<Record<string, string> | null> {
  if (process.env.SPOTIFY_FULL_AUDIO === "0") return null;
  const sid = extractSpotifyId(trackId);
  if (!sid) return null;
  const key = `sp:full:${sid}`;
  const hit = cache.get(key) as Record<string, string> | undefined;
  if (hit !== undefined) return hit;

  // 1. Optional spotdl binary if deployed
  const spotdlBin = process.env.SPOTDL_BIN || "spotdl";
  try {
    const { stdout } = await execFileAsync(
      spotdlBin,
      ["url", `https://open.spotify.com/track/${sid}`],
      { timeout: 30000 }
    );
    const url = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.startsWith("http://") || l.startsWith("https://"));
    if (url) {
      const result = { audio_source: "youtube", play_url: url };
      cache.set(key, result);
      return result;
    }
  } catch {
    // spotdl unavailable on host; fall back to high-confidence JioSaavn match
  }

  // 2. High-confidence JioSaavn full-stream match (same matching policy as apple_full_audio)
  const track = await spotifyGetTrackDetails(sid);
  if (!track) return null;
  const title = normTitle(track.name);
  const artistL = track.artist.toLowerCase().trim();
  if (!title) return null;

  const candidates = await jsSearchTracks(`${title} ${track.artist}`.trim(), 0, 5);
  let best: TrackItem | null = null;
  let bestScore = 2;
  for (const c of candidates) {
    const url = c.play_url || c.downloadUrls.at(-1)?.url;
    if (!url) continue;
    const ct = normTitle(c.name);
    if (ct !== title && !ct.startsWith(title) && !title.startsWith(ct)) continue;
    const ca = c.artist.toLowerCase().trim();
    const raw = c.name.toLowerCase();
    let score = ct === title ? 3 : 1;
    if (artistL && (artistL.includes(ca) || ca.includes(artistL))) score += 3;
    if (raw.includes("karaoke") || raw.includes("instrumental")) score -= 4;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (best && bestScore >= 6) {
    const url = best.play_url || best.downloadUrls.at(-1)?.url || "";
    if (url) {
      const result = {
        play_url: url,
        id: best.id,
        name: best.name,
        artist: best.artist,
        audio_source: "jiosaavn",
        source: "jiosaavn",
      };
      cache.set(key, result);
      return result;
    }
  }
  return null;
}
