import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fetchWithTimeout, sleep, TtlCache, unescapeHtml } from "./cache";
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

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";
const UA = {
  "User-Agent": "MusicAPI/3.6.0 (Spotify source; spotifyscraper/embed)",
};
const PATHFINDER_URL = "https://api-partner.spotify.com/pathfinder/v1/query";
const DEFAULT_BOOTSTRAP_TRACK = "4uLU6hMCjMI75M1A2tKUQC";
const TOKEN_EXPIRY_SKEW_MS = 60_000;

// Persisted-query hashes from spotifyscraper 3.9.2 (credential-free WebPlayer GraphQL)
const PF_OPS = {
  searchDesktop: "eff59fa0a3d026b88b56fddbcf4bdfa16a186b8175a5c1a358c072e053c2e5b0",
  getTrack: "612585ae06ba435ad26369870deaae23b5c8800a256cd8a57e08eddc25a37294",
  getAlbum: "b9bfabef66ed756e5e13f68a942deb60bd4125ec1f1be8cc42769dc0259b4b10",
  fetchPlaylist: "a65e12194ed5fc443a1cdebed5fabe33ca5b07b987185d63c72483867ad13cb4",
  queryArtistOverview: "ae0e2958a4ab645b35ca19ac04d0495ae12d9c5d7b7286217674801a9aab281a",
} as const;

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

function idFromUri(uri: unknown): string {
  if (typeof uri !== "string") return "";
  return uri.split(":").pop() || "";
}

function largestImage(images: unknown): string {
  if (!Array.isArray(images)) return "";
  let best = "";
  let bestW = -1;
  for (const img of images) {
    if (!img || typeof img !== "object") continue;
    const url = String((img as AnyRec).url || "");
    const w = Number((img as AnyRec).width ?? (img as AnyRec).maxWidth ?? 0) || 0;
    if (url && w >= bestW) {
      best = url;
      bestW = w;
    }
  }
  return best ? cleanImageUrl(best) : "";
}

function extractVisualImage(node: AnyRec | null | undefined): string {
  if (!node || typeof node !== "object") return "";
  return (
    largestImage(node.coverArt?.sources) ||
    largestImage(node.visuals?.avatarImage?.sources) ||
    largestImage(node.visualIdentity?.squareCoverImage?.image?.data?.sources) ||
    largestImage(node.visualIdentity?.image) ||
    largestImage(node.images?.items?.[0]?.sources) ||
    largestImage(node.images) ||
    ""
  );
}

// =========================================================================
// Keyless anonymous bearer token (bootstrapped from public embed page)
// =========================================================================

let pfSession: { token: string; expiresAtMs: number } | null = null;
let pfInflight: Promise<string | null> | null = null;

function rememberSessionFromNextData(nextData: AnyRec): void {
  const session = nextData?.props?.pageProps?.state?.settings?.session;
  const token = typeof session?.accessToken === "string" ? session.accessToken : "";
  const exp = Number(session?.accessTokenExpirationTimestampMs || 0);
  if (token && exp > Date.now() + TOKEN_EXPIRY_SKEW_MS) {
    pfSession = { token, expiresAtMs: exp };
  }
}

async function fetchEmbedNextData(
  kind: "track" | "album" | "playlist" | "artist",
  sid: string
): Promise<AnyRec> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchWithTimeout(`https://open.spotify.com/embed/${kind}/${sid}`, {
        headers: { "User-Agent": BROWSER_UA },
        timeoutMs: 12000,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const html = await r.text();
      const m = NEXT_DATA_RE.exec(html);
      if (!m || !m[1]) throw new Error("embed page has no __NEXT_DATA__");
      const parsed = JSON.parse(m[1]) as AnyRec;
      rememberSessionFromNextData(parsed);
      return parsed;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await sleep(500);
    }
  }
  throw new Error(`embed fetch failed for ${kind}/${sid}: ${String(lastErr)}`);
}

async function getAnonymousToken(forceRefresh = false): Promise<string | null> {
  if (
    !forceRefresh &&
    pfSession &&
    Date.now() < pfSession.expiresAtMs - TOKEN_EXPIRY_SKEW_MS
  ) {
    return pfSession.token;
  }
  if (forceRefresh) pfSession = null;
  if (pfInflight) return pfInflight;

  pfInflight = (async () => {
    try {
      const nd = await fetchEmbedNextData("track", DEFAULT_BOOTSTRAP_TRACK);
      const token = nd?.props?.pageProps?.state?.settings?.session?.accessToken;
      if (typeof token === "string" && token) {
        const exp =
          Number(
            nd?.props?.pageProps?.state?.settings?.session?.accessTokenExpirationTimestampMs
          ) || Date.now() + 30 * 60 * 1000;
        pfSession = { token, expiresAtMs: exp };
        return token;
      }
      return null;
    } catch {
      return null;
    } finally {
      pfInflight = null;
    }
  })();

  return pfInflight;
}

async function pathfinderQuery(
  operationName: keyof typeof PF_OPS,
  variables: AnyRec
): Promise<AnyRec | null> {
  let token = await getAnonymousToken(false);
  if (!token) return null;

  const params = {
    operationName,
    variables: JSON.stringify(variables),
    extensions: JSON.stringify({
      persistedQuery: { version: 1, sha256Hash: PF_OPS[operationName] },
    }),
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchWithTimeout(PATHFINDER_URL, {
        params,
        headers: {
          Authorization: `Bearer ${token}`,
          "app-platform": "WebPlayer",
          "User-Agent": BROWSER_UA,
          Accept: "application/json",
        },
        timeoutMs: 10000,
      });
      if (r.status === 401 && attempt === 0) {
        token = await getAnonymousToken(true);
        if (!token) return null;
        continue;
      }
      if (!r.ok) return null;
      const body = (await r.json()) as AnyRec;
      if (!body || typeof body.data !== "object" || body.data === null) return null;
      return body.data as AnyRec;
    } catch {
      if (attempt === 0) await sleep(300);
    }
  }
  return null;
}

// =========================================================================
// Normalizers (Pathfinder GraphQL, Embed __NEXT_DATA__, and Web API v1)
// =========================================================================

function normPathfinderTrack(
  raw: unknown,
  fallbackAlbum = "",
  fallbackAlbumId = "",
  fallbackImage = "",
  fallbackYear = ""
): TrackItem | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as AnyRec;
  const sid = String(t.id || idFromUri(t.uri) || "");
  const name = unescapeHtml(t.name || "");
  if (!sid || !name) return null;

  const artistItems: AnyRec[] = Array.isArray(t.artists?.items)
    ? t.artists.items
    : Array.isArray(t.firstArtist?.items)
      ? [...t.firstArtist.items, ...(Array.isArray(t.otherArtists?.items) ? t.otherArtists.items : [])]
      : [];
  const artist =
    artistItems
      .map((a) => String(a?.profile?.name || a?.name || ""))
      .filter(Boolean)
      .join(", ") || "Unknown Artist";
  const firstAid = artistItems[0]
    ? String(artistItems[0].id || idFromUri(artistItems[0].uri) || "")
    : "";

  const alb = t.albumOfTrack && typeof t.albumOfTrack === "object" ? t.albumOfTrack : null;
  const album = unescapeHtml(alb?.name || fallbackAlbum || "");
  const aid = String(alb?.id || idFromUri(alb?.uri) || fallbackAlbumId || "");
  const durationMs =
    Number(t.duration?.totalMilliseconds ?? t.trackDuration?.totalMilliseconds ?? 0) || 0;
  const image =
    extractVisualImage(alb) || extractVisualImage(t) || fallbackImage || "/static/default-album.png";
  const yearRaw =
    alb?.date?.year ??
    (typeof alb?.date?.isoString === "string" ? alb.date.isoString.slice(0, 4) : "") ??
    fallbackYear;
  const year = yearRaw ? String(yearRaw).slice(0, 4) : "";
  const playCount = Number.parseInt(String(t.playcount ?? t.playCount ?? 0), 10) || 0;

  return {
    id: `sp:${sid}`,
    name,
    artist: unescapeHtml(artist),
    album,
    albumId: aid ? `sp:${aid}` : "",
    artistId: firstAid ? `sp:${firstAid}` : "",
    duration: durationMs ? String(Math.floor(durationMs / 1000)) : "",
    year,
    playCount,
    play_url: "",
    preview_url: "",
    audio_source: "spotify-preview",
    source: "spotify",
    downloadUrls: [],
    image,
    language: "",
    url: `https://open.spotify.com/track/${sid}`,
    mood: detectMood(name, album),
  };
}

function normTrack(t: unknown, albumName = "", fallbackImage = ""): TrackItem | null {
  if (!t || typeof t !== "object") return null;
  const rec = t as AnyRec;
  const uriPart = idFromUri(rec.uri);
  const sid = uriPart || String(rec.id || "");
  const name = unescapeHtml(rec.title || rec.name || "");
  if (!sid || !name) return null;

  let artist = String(rec.subtitle || "").replaceAll("\u00a0", ", ");
  let artistId = "";
  if (Array.isArray(rec.artists) && rec.artists.length > 0) {
    artist = rec.artists
      .filter((a: AnyRec) => a?.name)
      .map((a: AnyRec) => String(a.name))
      .join(", ");
    const first = rec.artists[0];
    const aid = first?.id || idFromUri(first?.uri);
    if (aid) artistId = `sp:${aid}`;
  }

  const albumObj = rec.album && typeof rec.album === "object" ? rec.album : null;
  const album = unescapeHtml(albumName || String(albumObj?.name || ""));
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
  const rd = String(
    rec.releaseDate?.isoString || rec.release_date || albumObj?.release_date || ""
  );
  const year = rd ? rd.slice(0, 4) : "";
  const playCount = Number(rec.play_count ?? 0) || 0;

  return {
    id: `sp:${sid}`,
    name,
    artist: unescapeHtml(artist || "Unknown Artist"),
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
  const data = await fetchEmbedNextData(kind, sid);
  const state = data?.props?.pageProps?.state;
  if (!state || typeof state !== "object" || !("data" in state)) {
    throw new Error(`embed page has no usable state for ${kind}/${sid}`);
  }
  return state.data as AnyRec;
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

// =========================================================================
// Entity Lookups (Embed for 30s previews + Pathfinder for rich metadata)
// =========================================================================

export async function spotifyGetTrackDetails(trackId: string): Promise<TrackItem | null> {
  const sid = extractSpotifyId(trackId);
  if (!sid) return null;
  const key = `sp:track:${sid}`;
  const hit = cache.get(key) as TrackItem | undefined;
  if (hit !== undefined) return hit;

  let embedTrack: TrackItem | null = null;
  try {
    const { entity } = await fetchEmbedTracks("track", sid);
    embedTrack = normTrack(entity);
  } catch {
    embedTrack = null;
  }

  if (embedTrack) {
    cache.set(key, embedTrack);
    return embedTrack;
  }

  const pf = await pathfinderQuery("getTrack", { uri: `spotify:track:${sid}` });
  const pfTrack = normPathfinderTrack(pf?.trackUnion);
  if (pfTrack) cache.set(key, pfTrack);
  return pfTrack;
}

export async function spotifyGetAlbumTracks(albumId: string): Promise<TrackItem[]> {
  const sid = extractSpotifyId(albumId);
  if (!sid) return [];
  const key = `sp:album:${sid}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;

  try {
    const { tracks } = await fetchEmbedTracks("album", sid);
    if (tracks.length > 0) {
      cache.set(key, tracks);
      return tracks;
    }
  } catch {
    // Fall through to Pathfinder getAlbum
  }

  const pf = await pathfinderQuery("getAlbum", {
    uri: `spotify:album:${sid}`,
    locale: "",
    offset: 0,
    limit: 50,
  });
  const alb = pf?.albumUnion;
  if (alb && typeof alb === "object") {
    const albumName = String(alb.name || "");
    const cover = extractVisualImage(alb);
    const year = String(alb.date?.isoString || alb.date?.year || "").slice(0, 4);
    const items: AnyRec[] = Array.isArray(alb.tracksV2?.items)
      ? alb.tracksV2.items
      : Array.isArray(alb.tracks?.items)
        ? alb.tracks.items
        : [];
    const tracks = items
      .map((it) => normPathfinderTrack(it?.track || it, albumName, sid, cover, year))
      .filter((t): t is TrackItem => t !== null);
    if (tracks.length > 0) {
      cache.set(key, tracks);
      return tracks;
    }
  }
  return [];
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
    const rawImages =
      entity.visualIdentity?.image ||
      entity.coverArt?.sources ||
      entity.images ||
      entity.image;
    const image =
      typeof rawImages === "string"
        ? cleanImageUrl(rawImages)
        : largestImage(rawImages);
    if (tracks.length > 0) {
      const res = {
        name: unescapeHtml(entity.name || entity.title || ""),
        image,
        description: unescapeHtml(entity.description || ""),
        songs: tracks,
      };
      cache.set(key, res);
      return res;
    }
  } catch {
    // Fall through to Pathfinder fetchPlaylist
  }

  const pf = await pathfinderQuery("fetchPlaylist", {
    uri: `spotify:playlist:${sid}`,
    offset: 0,
    limit: 100,
    enableWatchFeedEntrypoint: false,
  });
  const pl = pf?.playlistV2;
  if (pl && typeof pl === "object") {
    const items: AnyRec[] = Array.isArray(pl.content?.items) ? pl.content.items : [];
    const songs = items
      .map((it) => normPathfinderTrack(it?.itemV2?.data))
      .filter((t): t is TrackItem => t !== null);
    const res = {
      name: unescapeHtml(pl.name || ""),
      image: extractVisualImage(pl),
      description: unescapeHtml(pl.description || ""),
      songs,
    };
    if (songs.length > 0) cache.set(key, res);
    return res;
  }

  return { name: "", image: "", description: "", songs: [] };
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

  const [pfRes, embedRes] = await Promise.allSettled([
    pathfinderQuery("queryArtistOverview", {
      uri: `spotify:artist:${sid}`,
      locale: "",
      includePrerelease: false,
    }),
    fetchEmbedTracks("artist", sid),
  ]);

  const previewById = new Map<string, string>();
  const embedData = embedRes.status === "fulfilled" ? embedRes.value : null;
  if (embedData) {
    for (const t of embedData.tracks) {
      if (t.preview_url) previewById.set(t.id, t.preview_url);
    }
  }

  const au = pfRes.status === "fulfilled" ? pfRes.value?.artistUnion : null;
  if (au && typeof au === "object" && au.profile?.name) {
    const artistName = unescapeHtml(au.profile.name);
    const topRaw: AnyRec[] = Array.isArray(au.discography?.topTracks?.items)
      ? au.discography.topTracks.items
      : [];
    const topSongs = topRaw
      .map((it) => {
        const track = normPathfinderTrack(it?.track || it);
        if (track && previewById.has(track.id)) {
          track.preview_url = previewById.get(track.id) || "";
        }
        return track;
      })
      .filter((t): t is TrackItem => t !== null);

    const releaseGroups: AnyRec[] = [
      ...(Array.isArray(au.discography?.albums?.items) ? au.discography.albums.items : []),
      ...(Array.isArray(au.discography?.singles?.items) ? au.discography.singles.items : []),
    ];
    const topAlbums: AnyRec[] = [];
    const seenAlb = new Set<string>();
    for (const group of releaseGroups) {
      for (const rel of Array.isArray(group?.releases?.items) ? group.releases.items : []) {
        const aid = String(rel?.id || idFromUri(rel?.uri) || "");
        if (!aid || seenAlb.has(aid)) continue;
        seenAlb.add(aid);
        topAlbums.push({
          id: `sp:${aid}`,
          name: unescapeHtml(rel.name || "Unknown Album"),
          artist: artistName,
          image: extractVisualImage(rel) || "/static/default-album.png",
          year: String(rel.date?.year || rel.date?.isoString || "").slice(0, 4),
          type: "album",
          source: "spotify",
        });
        if (topAlbums.length >= 10) break;
      }
      if (topAlbums.length >= 10) break;
    }

    const relRaw: AnyRec[] = Array.isArray(au.relatedContent?.relatedArtists?.items)
      ? au.relatedContent.relatedArtists.items
      : [];
    const relatedArtists = relRaw
      .map((ra) => {
        const rid = String(ra?.id || idFromUri(ra?.uri) || "");
        const rname = unescapeHtml(ra?.profile?.name || "");
        if (!rid || !rname) return null;
        return {
          id: `sp:${rid}`,
          name: rname,
          image: extractVisualImage(ra) || "/static/default-album.png",
          type: "artist",
          source: "spotify",
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const rawBio = String(au.profile?.biography?.text || "");
    const cleanBio = unescapeHtml(rawBio.replace(/<[^>]+>/g, "")).trim();

    const out = {
      id: `sp:${sid}`,
      name: artistName,
      image: extractVisualImage(au) || "/static/default-album.png",
      follower_count: String(au.stats?.followers ?? 0),
      bio: cleanBio,
      top_songs: topSongs.length > 0 ? topSongs : embedData?.tracks || [],
      top_albums: topAlbums,
      related_artists: relatedArtists,
    };
    cache.set(key, out);
    return out;
  }

  if (embedData) {
    const out = {
      id: `sp:${sid}`,
      name: unescapeHtml(embedData.entity.name || "Unknown Artist"),
      image:
        largestImage(embedData.entity.visualIdentity?.image) ||
        largestImage(embedData.entity.coverArt?.sources) ||
        "/static/default-album.png",
      follower_count: "",
      bio: "",
      top_songs: embedData.tracks,
      top_albums: [],
      related_artists: [],
    };
    cache.set(key, out);
    return out;
  }

  return null;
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

// =========================================================================
// Search (Pathfinder keyless primary + optional Web API v1 fallback)
// =========================================================================

async function searchViaPathfinder(query: string, limit = 10): Promise<SearchAllResult | null> {
  const data = await pathfinderQuery("searchDesktop", {
    searchTerm: query,
    offset: 0,
    limit: Math.max(1, Math.min(limit, 20)),
    numberOfTopResults: 5,
    includeAudiobooks: false,
    includePreReleases: true,
    includeAlbumPreReleases: false,
    includeAuthors: false,
    includeEpisodeContentRatingsV2: false,
  });
  const sv = data?.searchV2;
  if (!sv || typeof sv !== "object") return null;

  const rawTracks: TrackItem[] = (Array.isArray(sv.tracksV2?.items) ? sv.tracksV2.items : [])
    .map((it: AnyRec) => normPathfinderTrack(it?.item?.data))
    .filter((t: TrackItem | null): t is TrackItem => t !== null);
  const tracks: TrackItem[] = rankSongs(dedupeSongs(rawTracks), query).slice(0, limit);

  const albums = (Array.isArray(sv.albumsV2?.items) ? sv.albumsV2.items : [])
    .map((it: AnyRec) => {
      const a = it?.data;
      const aid = String(a?.id || idFromUri(a?.uri) || "");
      const name = unescapeHtml(a?.name || "");
      if (!aid || !name) return null;
      const artist =
        (Array.isArray(a.artists?.items)
          ? a.artists.items
              .map((x: AnyRec) => String(x?.profile?.name || ""))
              .filter(Boolean)
              .join(", ")
          : "") || "Various Artists";
      return {
        id: `sp:${aid}`,
        name,
        artist: unescapeHtml(artist),
        image: extractVisualImage(a) || "/static/default-album.png",
        year: String(a.date?.year || a.date?.isoString || "").slice(0, 4),
        type: "album",
        source: "spotify",
      };
    })
    .filter((x: AnyRec | null): x is AnyRec => x !== null)
    .slice(0, 6);

  const playlists = (Array.isArray(sv.playlists?.items) ? sv.playlists.items : [])
    .map((it: AnyRec) => {
      const p = it?.data;
      const pid = String(p?.id || idFromUri(p?.uri) || "");
      const name = unescapeHtml(p?.name || "");
      if (!pid || !name) return null;
      return {
        id: `sp:${pid}`,
        name,
        description: unescapeHtml(p.description || "Playlist"),
        image: extractVisualImage(p) || "/static/default-album.png",
        type: "playlist",
        source: "spotify",
      };
    })
    .filter((x: AnyRec | null): x is AnyRec => x !== null)
    .slice(0, 6);

  const artists = (Array.isArray(sv.artists?.items) ? sv.artists.items : [])
    .map((it: AnyRec) => {
      const a = it?.data;
      const aid = String(a?.id || idFromUri(a?.uri) || "");
      const name = unescapeHtml(a?.profile?.name || "");
      if (!aid || !name) return null;
      return {
        id: `sp:${aid}`,
        name,
        image: extractVisualImage(a) || "/static/default-album.png",
        type: "artist",
        source: "spotify",
      };
    })
    .filter((x: AnyRec | null): x is AnyRec => x !== null)
    .slice(0, 6);

  if (tracks.length > 0 && !tracks[0].preview_url) {
    const detail = await spotifyGetTrackDetails(tracks[0].id).catch(() => null);
    if (detail?.preview_url) {
      tracks[0] = {
        ...tracks[0],
        preview_url: detail.preview_url,
        year: tracks[0].year || detail.year,
      };
    }
  }

  const topQuery: AnyRec[] = [];
  if (tracks.length > 0) topQuery.push({ ...tracks[0], type: "song" });
  else if (artists.length > 0) {
    topQuery.push({ ...artists[0], type: "artist", description: "Artist" });
  }

  const sections = { topQuery, songs: tracks, albums, artists, playlists };
  return {
    songs: tracks,
    albums,
    playlists,
    artists,
    topQuery,
    sectionsOrder: (["topQuery", "songs", "albums", "artists", "playlists"] as const).filter(
      (k) => sections[k].length > 0
    ),
  };
}

let clientCredsToken: { token: string; expiresAt: number } | null = null;

async function getSpotifyClientToken(): Promise<string | null> {
  if (clientCredsToken && Date.now() < clientCredsToken.expiresAt - 10000) {
    return clientCredsToken.token;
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
      clientCredsToken = {
        token: String(data.access_token),
        expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      };
      return clientCredsToken.token;
    }
  } catch {
    return null;
  }
  return null;
}

async function searchViaSpotifyWebApi(
  query: string,
  limit = 10
): Promise<SearchAllResult | null> {
  const token = await getSpotifyClientToken();
  if (!token) return null;
  try {
    const r = await fetchWithTimeout("https://api.spotify.com/v1/search", {
      params: { q: query, type: "track,album,playlist,artist", limit },
      headers: { Authorization: `Bearer ${token}`, ...UA },
      timeoutMs: 8000,
    });
    if (!r.ok) return null;
    const data = (await r.json()) as AnyRec;
    const rawTracks: TrackItem[] = (Array.isArray(data.tracks?.items) ? data.tracks.items : [])
      .map((t: AnyRec) => normTrack(t))
      .filter((t: TrackItem | null): t is TrackItem => t !== null);
    const tracks: TrackItem[] = rankSongs(dedupeSongs(rawTracks), query).slice(0, limit);
    if (tracks.length > 0 && !tracks[0].preview_url) {
      const detail = await spotifyGetTrackDetails(tracks[0].id).catch(() => null);
      if (detail?.preview_url) tracks[0] = { ...tracks[0], preview_url: detail.preview_url };
    }
    const albums = (Array.isArray(data.albums?.items) ? data.albums.items : [])
      .filter((a: AnyRec) => a?.id)
      .map((a: AnyRec) => ({
        id: `sp:${a.id}`,
        name: String(a.name || "Unknown Album"),
        artist:
          (Array.isArray(a.artists)
            ? a.artists.map((x: AnyRec) => x?.name).filter(Boolean).join(", ")
            : "") || "Various Artists",
        image: largestImage(a.images) || "/static/default-album.png",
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
        description: unescapeHtml(p.description || "Playlist"),
        image: largestImage(p.images) || "/static/default-album.png",
        type: "playlist",
        source: "spotify",
      }))
      .slice(0, 6);
    const artists = (Array.isArray(data.artists?.items) ? data.artists.items : [])
      .filter((a: AnyRec) => a?.id)
      .map((a: AnyRec) => ({
        id: `sp:${a.id}`,
        name: String(a.name || "Unknown Artist"),
        image: largestImage(a.images) || "/static/default-album.png",
        type: "artist",
        source: "spotify",
      }))
      .slice(0, 6);

    const topQuery: AnyRec[] = [];
    if (tracks.length > 0) topQuery.push({ ...tracks[0], type: "song" });
    else if (artists.length > 0) {
      topQuery.push({ ...artists[0], type: "artist", description: "Artist" });
    }
    const sections = { topQuery, songs: tracks, albums, artists, playlists };
    return {
      songs: tracks,
      albums,
      playlists,
      artists,
      topQuery,
      sectionsOrder: (["topQuery", "songs", "albums", "artists", "playlists"] as const).filter(
        (k) => sections[k].length > 0
      ),
    };
  } catch {
    return null;
  }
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

  const result =
    (await searchViaPathfinder(trimmed, 10)) ||
    (await searchViaSpotifyWebApi(trimmed, 10)) ||
    empty;

  if (
    result.songs.length ||
    result.albums.length ||
    result.playlists.length ||
    result.artists.length
  ) {
    cache.set(key, result);
  }
  return result;
}

export async function spotifySearchTracks(query: string, limit = 10): Promise<TrackItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const key = `sp:tracks:${trimmed.toLowerCase()}:${limit}`;
  const hit = cache.get(key) as TrackItem[] | undefined;
  if (hit !== undefined) return hit;

  const res =
    (await searchViaPathfinder(trimmed, limit)) ||
    (await searchViaSpotifyWebApi(trimmed, limit));
  const out = (res?.songs || []).slice(0, limit);
  if (out.length > 0) cache.set(key, out);
  return out;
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
      out.push({
        title: a.name,
        type: "album",
        artist: a.artist || "",
        image: a.image,
        id: a.id,
      });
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

export async function spotifyGetRecommendations(
  trackId: string,
  limit = 20
): Promise<TrackItem[]> {
  const seed = await spotifyGetTrackDetails(trackId);
  if (!seed) return [];
  const out: TrackItem[] = [];
  const seen = new Set<string>([seed.id]);
  const primaryArtist = seed.artist.split(",")[0].trim();

  if (seed.artistId) {
    const artist = await spotifyGetArtistDetails(seed.artistId).catch(() => null);
    for (const t of artist?.top_songs || []) {
      if (t?.id && !seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
      if (out.length >= Math.min(limit, 8)) break;
    }
  }

  if (out.length < 6 && primaryArtist) {
    for (const t of await spotifySearchTracks(`${primaryArtist} songs`, limit)) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
      if (out.length >= limit) break;
    }
  }

  if (out.length < 6 && primaryArtist) {
    for (const t of await jsSearchTracks(`${primaryArtist} songs`, 0, limit)) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
      if (out.length >= limit) break;
    }
  }

  return out.slice(0, limit);
}

// =========================================================================
// Full-audio resolver (spotdl -> JioSaavn match -> yt-dlp fallback)
// =========================================================================

function normTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\s*-\s*(remaster(ed)?|radio edit|single version|album version|feat\..*).*$/i, " ")
    .replace(/feat\.?|ft\.?|featuring/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function youtubeFullAudioMatch(
  title: string,
  artist: string
): Promise<Record<string, string> | null> {
  const clean = normTitle(title);
  const firstArtist = artist.split(",")[0].trim();
  const q = `${clean} ${firstArtist} official audio`.trim();
  const args = [
    "-J",
    "--no-warnings",
    "-f",
    "bestaudio[ext=m4a]/bestaudio",
    "--no-playlist",
    "--socket-timeout",
    "8",
    "--extractor-args",
    "youtube:player_client=android",
  ];
  if (process.env.YTDLP_NO_CHECK_CERT) args.push("--no-check-certificates");
  args.push(`ytsearch1:${q}`);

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
      audio_source: "youtube",
      source: "youtube",
    };
  } catch {
    return null;
  }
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
      const result = { audio_source: "youtube", play_url: url, source: "youtube" };
      cache.set(key, result);
      return result;
    }
  } catch {
    // spotdl unavailable on host
  }

  const track = await spotifyGetTrackDetails(sid);
  if (!track) return null;
  const title = normTitle(track.name);
  const firstArtist = track.artist.split(",")[0].trim();
  const artistL = firstArtist.toLowerCase();
  if (!title) return null;

  // 2. High-confidence JioSaavn full-stream match
  const candidates: TrackItem[] = [];
  const seen = new Set<string>();
  for (const q of [`${title} ${firstArtist}`.trim(), title]) {
    const found = await jsSearchTracks(q, 0, 5).catch(() => []);
    for (const c of found) {
      if (c.id && !seen.has(c.id)) {
        seen.add(c.id);
        candidates.push(c);
      }
    }
  }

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

  // 3. yt-dlp official-audio fallback (bundled in Dockerfile)
  const yt = await youtubeFullAudioMatch(track.name, track.artist);
  if (yt) {
    cache.set(key, yt);
    return yt;
  }

  return null;
}
