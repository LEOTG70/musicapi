import type {
  AlbumCard,
  AlbumDetail,
  ArtistCard,
  ArtistDetail,
  DiscoverData,
  PlaylistCard,
  PlaylistDetail,
  SearchBundle,
  Track,
} from "@/lib/types";

export const CATALOG_BASE =
  process.env.JIOSAAVN_API_BASE ?? "https://jiosaavn-api-privatecvc2.vercel.app";

export class CatalogError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "CatalogError";
    this.status = status;
  }
}

type Unknown = Record<string, unknown>;

function obj(value: unknown): Unknown {
  return value !== null && typeof value === "object" ? (value as Unknown) : {};
}

function str(value: unknown, fallback = ""): string {
  if (typeof value === "string") return decodeEntities(value).trim();
  if (typeof value === "number") return String(value);
  return fallback;
}

function num(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const cleaned = Number(value.replace(/[^0-9.]/g, ""));
    if (Number.isFinite(cleaned)) return cleaned;
  }
  return fallback;
}

function decodeEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function pickImage(value: unknown): string {
  if (typeof value === "string" && value.startsWith("http")) return value;
  if (Array.isArray(value)) {
    let best = "";
    let bestSize = -1;
    for (const entry of value) {
      const item = obj(entry);
      const link = str(item.link);
      const size = num(str(item.quality).split("x")[0]);
      if (link && size >= bestSize) {
        best = link;
        bestSize = size;
      }
    }
    return best;
  }
  return "";
}

function nameList(value: unknown): { names: string; ids: string[] } {
  if (typeof value === "string") {
    const names = value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .join(", ");
    return { names, ids: [] };
  }
  if (Array.isArray(value)) {
    const names: string[] = [];
    const ids: string[] = [];
    for (const entry of value) {
      const item = obj(entry);
      const name = str(item.name);
      if (!name) continue;
      names.push(name);
      const id = str(item.id);
      if (id) ids.push(id);
    }
    return { names: names.join(", "), ids };
  }
  return { names: "", ids: [] };
}

function idealStream(value: unknown): string {
  if (!Array.isArray(value)) return "";
  const streams = value
    .map((entry) => {
      const item = obj(entry);
      return { link: str(item.link), quality: num(str(item.quality)) };
    })
    .filter((entry) => entry.link);
  streams.sort((a, b) => b.quality - a.quality);
  return streams[0]?.link ?? "";
}

export function toTrack(value: unknown): Track | null {
  const item = obj(value);
  const id = str(item.id);
  const title = str(item.name) || str(item.title);
  if (!id || !title) return null;
  const album = obj(item.album);
  const primary = nameList(item.primaryArtists ?? item.primary_artists ?? item.artists);
  const featured = nameList(item.featuredArtists);
  const artist = primary.names || featured.names || "Unknown artist";
  return {
    id,
    title,
    artist,
    artistIds: primary.ids,
    album: str(album.name) || str(item.album),
    albumId: str(album.id) || str(item.albumId),
    cover: pickImage(item.image),
    duration: num(item.duration),
    audioUrl: idealStream(item.downloadUrl ?? item.download_url ?? item.media_url),
    language: str(item.language),
    year: str(item.year) || str(item.releaseDate).slice(0, 4),
    playCount: num(item.playCount),
    hasLyrics: str(item.hasLyrics) === "true" || item.hasLyrics === true,
  };
}

export function toAlbum(value: unknown): AlbumCard | null {
  const item = obj(value);
  const id = str(item.id);
  const title = str(item.name);
  if (!id || !title) return null;
  const primary = nameList(item.primaryArtists ?? item.primary_artists);
  return {
    id,
    title,
    cover: pickImage(item.image),
    artist: primary.names || str(item.primaryArtists),
    year: str(item.year) || str(item.releaseDate).slice(0, 4),
    songCount: num(item.songCount),
    language: str(item.language),
  };
}

export function toArtist(value: unknown): ArtistCard | null {
  const item = obj(value);
  const id = str(item.id);
  const name = str(item.name) || str(item.title);
  if (!id || !name) return null;
  return {
    id,
    name,
    image: pickImage(item.image),
    role: str(item.role) || "Artist",
  };
}

export function toPlaylist(value: unknown): PlaylistCard | null {
  const item = obj(value);
  const id = str(item.id);
  const title = str(item.name) || str(item.title);
  if (!id || !title) return null;
  const owner = [str(item.firstname), str(item.lastname)].filter(Boolean).join(" ");
  return {
    id,
    title,
    cover: pickImage(item.image),
    songCount: num(item.songCount),
    owner: owner || str(item.username) || "JioSaavn",
    description: str(item.description) || str(item.subtitle),
  };
}

function collectTracks(value: unknown, limit = 40): Track[] {
  if (!Array.isArray(value)) return [];
  const out: Track[] = [];
  for (const entry of value) {
    const track = toTrack(entry);
    if (track) out.push(track);
    if (out.length >= limit) break;
  }
  return out;
}

function collectAlbums(value: unknown, limit = 20): AlbumCard[] {
  if (!Array.isArray(value)) return [];
  const out: AlbumCard[] = [];
  for (const entry of value) {
    const album = toAlbum(entry);
    if (album) out.push(album);
    if (out.length >= limit) break;
  }
  return out;
}

function collectPlaylists(value: unknown, limit = 20): PlaylistCard[] {
  if (!Array.isArray(value)) return [];
  const out: PlaylistCard[] = [];
  for (const entry of value) {
    const playlist = toPlaylist(entry);
    if (playlist) out.push(playlist);
    if (out.length >= limit) break;
  }
  return out;
}

function collectArtists(value: unknown, limit = 20): ArtistCard[] {
  if (!Array.isArray(value)) return [];
  const out: ArtistCard[] = [];
  for (const entry of value) {
    const artist = toArtist(entry);
    if (artist) out.push(artist);
    if (out.length >= limit) break;
  }
  return out;
}

async function request(path: string, revalidate = 600): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${CATALOG_BASE}${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new CatalogError(
      error instanceof Error && error.name === "TimeoutError"
        ? "The music service took too long to respond."
        : "Could not reach the music service.",
    );
  }
  if (!res.ok) {
    throw new CatalogError(`Music service returned ${res.status}.`, res.status === 404 ? 404 : 502);
  }
  const json = obj(await res.json());
  if (str(json.status) !== "SUCCESS") {
    throw new CatalogError(str(json.message) || "Music service returned an error.");
  }
  return json.data;
}

export async function searchSongs(query: string, limit = 30): Promise<Track[]> {
  const data = obj(await request(`/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`, 300));
  return collectTracks(data.results, limit);
}

export async function searchAlbums(query: string, limit = 20): Promise<AlbumCard[]> {
  const data = obj(await request(`/search/albums?query=${encodeURIComponent(query)}&limit=${limit}`, 300));
  return collectAlbums(data.results, limit);
}

export async function searchArtists(query: string, limit = 20): Promise<ArtistCard[]> {
  const data = obj(await request(`/search/artists?query=${encodeURIComponent(query)}&limit=${limit}`, 300));
  return collectArtists(data.results, limit);
}

export async function searchPlaylists(query: string, limit = 20): Promise<PlaylistCard[]> {
  const data = obj(await request(`/search/playlists?query=${encodeURIComponent(query)}&limit=${limit}`, 300));
  return collectPlaylists(data.results, limit);
}

export async function searchAll(query: string): Promise<SearchBundle> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: "",
      songs: [],
      albums: [],
      artists: [],
      playlists: [],
      counts: { songs: 0, albums: 0, artists: 0, playlists: 0 },
    };
  }
  const [songs, albums, artists, playlists] = await Promise.all([
    searchSongs(trimmed, 24).catch(() => []),
    searchAlbums(trimmed, 12).catch(() => []),
    searchArtists(trimmed, 10).catch(() => []),
    searchPlaylists(trimmed, 10).catch(() => []),
  ]);
  if (!songs.length && !albums.length && !artists.length && !playlists.length) {
    throw new CatalogError(`No results for "${trimmed}". Try a different spelling.`, 404);
  }
  return {
    query: trimmed,
    songs,
    albums,
    artists,
    playlists,
    counts: {
      songs: songs.length,
      albums: albums.length,
      artists: artists.length,
      playlists: playlists.length,
    },
  };
}

export async function getSong(id: string): Promise<Track | null> {
  const data = await request(`/songs?id=${encodeURIComponent(id)}`, 1800);
  const entry = Array.isArray(data) ? data[0] : data;
  return toTrack(entry);
}

async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const position = cursor;
      cursor += 1;
      results[position] = await worker(items[position]);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * The modules endpoint only returns song ids for trending rows, without artwork or streams.
 * Resolve those entries through the song endpoint so every shelf is immediately playable.
 */
async function hydrateTracks(tracks: Track[]): Promise<Track[]> {
  const hydrated = [...tracks];
  await mapLimit(
    tracks.map((track, position) => ({ track, position })),
    6,
    async ({ track, position }) => {
      if (track.audioUrl && track.cover) return;
      try {
        const detail = await getSong(track.id);
        if (!detail) return;
        hydrated[position] = {
          ...track,
          ...detail,
          title: detail.title || track.title,
          album: detail.album || track.album,
          albumId: detail.albumId || track.albumId,
          cover: detail.cover || track.cover,
          audioUrl: detail.audioUrl || track.audioUrl,
          artist: detail.artist || track.artist,
        };
      } catch {
        // Leave the entry as-is; the UI already handles missing artwork and streams.
      }
    },
  );
  return hydrated;
}

export async function getAlbum(id: string): Promise<AlbumDetail> {
  const data = obj(await request(`/albums?id=${encodeURIComponent(id)}`, 1800));
  const album = toAlbum(data);
  if (!album) throw new CatalogError("Album not found.", 404);
  return { album, tracks: collectTracks(data.songs, 60) };
}

export async function getPlaylist(id: string): Promise<PlaylistDetail> {
  const data = obj(await request(`/playlists?id=${encodeURIComponent(id)}`, 1800));
  const playlist = toPlaylist(data);
  if (!playlist) throw new CatalogError("Playlist not found.", 404);
  return { playlist, tracks: collectTracks(data.songs, 80) };
}

export async function getArtist(id: string): Promise<ArtistDetail> {
  const data = obj(await request(`/artists?id=${encodeURIComponent(id)}`, 1800));
  const base = toArtist(data);
  if (!base) throw new CatalogError("Artist not found.", 404);
  const [songsData, albumsData] = await Promise.all([
    request(`/artists/${encodeURIComponent(id)}/songs`, 1800).catch(() => ({})),
    request(`/artists/${encodeURIComponent(id)}/albums`, 1800).catch(() => ({})),
  ]);
  const bioRaw = data.bio;
  const bio = Array.isArray(bioRaw)
    ? bioRaw.map((entry) => str(entry)).filter(Boolean).join(" ")
    : str(bioRaw);
  return {
    artist: {
      ...base,
      bio,
      followers: str(data.fanCount) || str(data.followerCount),
      verified: data.isVerified === true,
    },
    tracks: collectTracks(obj(songsData).results, 20),
    albums: collectAlbums(obj(albumsData).results, 12),
  };
}

export async function getDiscover(language = "hindi,english"): Promise<DiscoverData> {
  const data = obj(await request(`/modules?language=${encodeURIComponent(language)}`, 900));
  const trendingRaw = obj(data.trending);
  const chartsRaw = data.charts;
  const charts = collectPlaylists(
    Array.isArray(chartsRaw)
      ? chartsRaw
      : Object.values(obj(chartsRaw)).flatMap((value) => (Array.isArray(value) ? value : [])),
    8,
  );

  const artists: ArtistCard[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(trendingRaw.songs) ? trendingRaw.songs : []) {
    const song = obj(entry);
    for (const artistRaw of Array.isArray(song.primaryArtists) ? song.primaryArtists : []) {
      const artist = toArtist(artistRaw);
      if (artist && !seen.has(artist.id)) {
        seen.add(artist.id);
        artists.push(artist);
      }
    }
    if (artists.length >= 10) break;
  }

  const primaryLanguage = language.split(",")[0]?.trim() || "hindi";
  const [trending, newReleases] = await Promise.all([
    hydrateTracks(collectTracks(trendingRaw.songs, 12)),
    searchSongs(`${primaryLanguage} new songs`, 12).catch(() => [] as Track[]),
  ]);

  return {
    trending,
    newReleases,
    playlists: collectPlaylists(data.playlists, 12),
    charts,
    artists: artists.slice(0, 8),
  };
}

export async function getRecommendations(id: string): Promise<Track[]> {
  let seed: Track | null = null;
  try {
    seed = await getSong(id);
  } catch {
    seed = null;
  }
  if (!seed) {
    const discover = await getDiscover();
    return discover.trending;
  }
  const primaryArtist = seed.artist.split(",")[0]?.trim();
  const buckets: Track[][] = [];
  if (primaryArtist) buckets.push(await searchSongs(primaryArtist, 24).catch(() => []));
  if (seed.album) buckets.push(await searchSongs(`${seed.album} ${seed.language}`, 12).catch(() => []));
  if (seed.language) buckets.push(await searchSongs(`${seed.language} hits`, 12).catch(() => []));

  const out: Track[] = [];
  const seen = new Set<string>([seed.id]);
  for (const bucket of buckets) {
    for (const track of bucket) {
      if (seen.has(track.id) || !track.audioUrl) continue;
      seen.add(track.id);
      out.push(track);
      if (out.length >= 12) return out;
    }
  }
  if (out.length < 6) {
    const discover = await getDiscover();
    for (const track of discover.trending) {
      if (seen.has(track.id)) continue;
      seen.add(track.id);
      out.push(track);
      if (out.length >= 10) break;
    }
  }
  return out;
}

export async function getSongLyricsMeta(id: string): Promise<Track | null> {
  return getSong(id);
}
