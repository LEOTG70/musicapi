import { TtlCache, unescapeHtml } from "./cache";
import {
  jsGetAlbumById,
  jsGetArtistById,
  jsGetPlaylistById,
  jsGetSongById,
  jsGetSongSuggestions,
  jsSearchAlbums,
  jsSearchAll,
  jsSearchArtists,
  jsSearchPlaylists,
  jsSearchSongs,
  type QualityLink,
} from "./jiosaavn";

export interface TrackItem {
  id: string;
  name: string;
  artist: string;
  album: string;
  albumId?: string;
  artistId?: string;
  duration: string;
  year: string;
  playCount: number;
  play_url: string;
  preview_url?: string;
  audio_source?: string;
  source?: string;
  downloadUrls: QualityLink[];
  image: string;
  language: string;
  url: string;
  mood: string;
  bitrate?: string;
  type?: string;
}

export interface SearchAllResult {
  songs: TrackItem[];
  albums: Record<string, any>[];
  playlists: Record<string, any>[];
  artists: Record<string, any>[];
  topQuery: Record<string, any>[];
  sectionsOrder: string[];
}

export interface SuggestItem {
  title: string;
  type: string;
  artist: string;
  image: string;
  id: string;
}

type AnyRec = Record<string, any>;

const searchCache = new TtlCache<SearchAllResult>(120, 200);
const acCache = new TtlCache<AnyRec>(120, 200);

export function normKey(q: string | null | undefined): string {
  return (q ?? "").trim().toLowerCase();
}

export function normText(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

function normArtists(artist: unknown): string {
  const parts = String(artist ?? "")
    .replaceAll(" & ", ",")
    .split(",")
    .map((p) => normText(p))
    .filter(Boolean)
    .sort();
  return parts.join("|");
}

export function cleanImageUrl(url: unknown): string {
  if (!url || typeof url !== "string") return "/static/default-album.png";
  const trimmed = url.trim();
  if (
    (trimmed.startsWith("http://") ||
      trimmed.startsWith("https://") ||
      trimmed.startsWith("/")) &&
    !trimmed.startsWith("<!doctype") &&
    !trimmed.toLowerCase().includes("html")
  ) {
    return trimmed;
  }
  return "/static/default-album.png";
}

function firstImageUrl(item: AnyRec): string {
  const imgs = Array.isArray(item.image) ? item.image : [];
  for (const img of imgs) {
    if (img && typeof img === "object" && img.url) {
      return cleanImageUrl(img.url);
    }
  }
  return "";
}

function lastUrl(items: unknown): string {
  if (!Array.isArray(items)) return "";
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it && typeof it === "object" && typeof it.url === "string" && it.url) {
      return it.url;
    }
  }
  return "";
}

export function baseTitle(name: unknown): string {
  let s = normText(name);
  let changed = true;
  while (changed && s) {
    changed = false;
    for (const [op, cl] of [
      ["(", ")"],
      ["[", "]"],
    ] as const) {
      if (s.endsWith(cl)) {
        const idx = s.lastIndexOf(op);
        if (idx > 0) {
          s = s.slice(0, idx).trim();
          changed = true;
        }
      }
    }
  }
  return s;
}

export function pcBucket(raw: unknown): number {
  const pc = Number.parseInt(String(raw ?? 0), 10) || 0;
  if (pc <= 0) return 0;
  const s = String(pc);
  if (s.length <= 2) return pc;
  return Number.parseInt(s.slice(0, 2), 10) * 10 ** (s.length - 2);
}

export function dedupeSongs<T extends { name?: string; artist?: string }>(songs: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const t of songs || []) {
    const k = `${normText(t.name)}::${normArtists(t.artist)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

export function dedupeById<T extends { id?: unknown }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const it of items || []) {
    const k = String(it.id ?? "");
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    out.push(it);
  }
  return out;
}

export function rankSongs<T extends { name?: string; playCount?: unknown }>(
  songs: T[],
  query: string
): T[] {
  const q = normText(query);
  const rank = (t: T) => {
    const name = normText(t.name);
    const base = baseTitle(t.name);
    const tier = base === q ? 0 : base.startsWith(q) ? 1 : 2;
    const pc = Number.parseInt(String(t.playCount ?? 0), 10) || 0;
    return [tier, -pcBucket(pc), name === q ? 0 : 1, -pc] as const;
  };
  return [...(songs || [])].sort((a, b) => {
    const ka = rank(a);
    const kb = rank(b);
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i]) return ka[i] - kb[i];
    }
    return 0;
  });
}

export function mergeSongs<
  T extends { name?: string; playCount?: unknown; play_url?: string },
>(songs: T[], query: string): T[] {
  const q = normText(query);
  const rank = (t: T) => {
    const name = normText(t.name);
    const base = baseTitle(t.name);
    const tier = base === q ? 0 : base.startsWith(q) ? 1 : 2;
    const pc = Number.parseInt(String(t.playCount ?? 0), 10) || 0;
    const weight = t.play_url ? 10 : 1;
    return [tier, -pcBucket(pc) * weight, name === q ? 0 : 1, -pc] as const;
  };
  return [...(songs || [])].sort((a, b) => {
    const ka = rank(a);
    const kb = rank(b);
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i]) return ka[i] - kb[i];
    }
    return 0;
  });
}

const ROMANTIC_KEYWORDS = [
  "love", "romantic", "romance", "dil", "pyar", "pyaar", "ishq", "dhadkan", "chahat",
  "humsafar", "sanam", "jaan", "jaana", "jaane", "heart", "forever", "together", "sweetheart",
  "tum hi ho", "mohabat", "mohabbat", "sajna", "sajhna", "dildara", "akhiyaan",
  "yaara", "yaari", "yara", "sajni", "deewana", "deewani", "kesariya", "zaalima",
  "khairiyat", "tum se hi", "lofi flip", "lofi mix", "unplugged", "darasal", "piya",
  "saiyaan", "saiyyan", "heeriye", "ranjha", "heer", "laila", "majnu", "aashiqui",
  "aashiq", "lofi", "acoustic", "rehna", "tumhi", "dilbar", "mehboob", "mehbooba",
  "ghazal", "baahon", "bahon", "dua", "sajda", "ibadat", "jannat", "rooh", "dhadkanein",
  "tu hi", "meri jaan", "haye", "muskurahat", "naina", "nayan", "aankhen", "khwab",
  "dunya", "duniya", "jahan", "sapna",
];

const SAD_KEYWORDS = [
  "sad", "dard", "alone", "aloneness", "judai", "breakup", "cry", "emotional",
  "tanha", "bewafa", "judaa", "aansu", "separation", "gum", "maula", "tujhe bhula diya",
  "tanhai", "rona", "judaiyaan", "ashear", "mushkil", "khamoshi", "udaas", "udaasi",
  "ghalat", "zakhm", "dard-e-dil", "tadap", "aansoo",
];

const DANCE_KEYWORDS = [
  "party", "dance", "club", "remix", "dj", "groove", "beat", "beats", "nasha",
  "sharaab", "hangover", "dhamaka", "masti", "nacho", "thumka", "hip hop", "rap",
  "edm", "disco", "dhol", "bhangra", "machayenge", "swag", "apna time aayega",
  "party all night", "peene", "daru", "daaru", "beer", "whiskey", "vodka", "nashe",
  "bass", "remixed",
];

export function detectMood(name: string, album = ""): string {
  const text = `${name} ${album}`.toLowerCase();
  if (ROMANTIC_KEYWORDS.some((kw) => text.includes(kw))) return "romantic";
  if (SAD_KEYWORDS.some((kw) => text.includes(kw))) return "sad";
  if (DANCE_KEYWORDS.some((kw) => text.includes(kw))) return "dance";
  return "general";
}

export function parseSongPayload(track: AnyRec): TrackItem | null {
  try {
    const downloadUrl = lastUrl(track.downloadUrl);
    const imageUrl = cleanImageUrl(lastUrl(track.image));
    const primaryArtists = Array.isArray(track.artists?.primary)
      ? track.artists.primary
      : [];
    const artistNames = primaryArtists
      .filter((a: AnyRec) => a && typeof a === "object" && a.name)
      .map((a: AnyRec) => String(a.name).replaceAll("&amp;", "&"));

    let artistStr: string;
    if (artistNames.length > 0) {
      artistStr = artistNames.join(", ");
    } else if (track.primaryArtists) {
      artistStr = String(track.primaryArtists).replaceAll("&amp;", "&");
    } else if (track.singers) {
      artistStr = String(track.singers).replaceAll("&amp;", "&");
    } else {
      artistStr = "Unknown Artist";
    }

    const albumRaw = track.album;
    const albumName = unescapeHtml(
      albumRaw && typeof albumRaw === "object"
        ? (albumRaw.name ?? "N/A")
        : (albumRaw || "N/A")
    );
    const songName = unescapeHtml(track.name || track.title || "Unknown Song");
    const songId = track.id ?? "";
    const songToken =
      track.song && typeof track.song === "object" ? (track.song.token ?? "") : "";

    return {
      id: String(songToken || songId),
      name: songName,
      artist: unescapeHtml(artistStr),
      album: albumName,
      albumId:
        albumRaw && typeof albumRaw === "object" && albumRaw.id
          ? String(albumRaw.id)
          : undefined,
      artistId: primaryArtists[0]?.id ? String(primaryArtists[0].id) : undefined,
      duration: track.duration !== null && track.duration !== undefined ? String(track.duration) : "",
      year: track.year ? String(track.year) : "",
      playCount: Number.parseInt(String(track.playCount ?? 0), 10) || 0,
      play_url: downloadUrl,
      downloadUrls: Array.isArray(track.downloadUrl) ? track.downloadUrl : [],
      image: imageUrl || "/static/default-album.png",
      language: String(track.language ?? ""),
      url: String(track.url ?? ""),
      mood: detectMood(songName, albumName),
    };
  } catch {
    return null;
  }
}

export async function getAutocomplete(query: string): Promise<AnyRec> {
  const key = normKey(query);
  const hit = acCache.get(key);
  if (hit !== undefined) return hit;
  const payload = await jsSearchAll(query);
  acCache.set(key, payload);
  return payload;
}

export async function suggestItems(query: string, limit = 7): Promise<SuggestItem[]> {
  const payload = await getAutocomplete(query);
  const out: SuggestItem[] = [];
  const seen = new Set<string>();

  const push = (title: unknown, typ: unknown, artist = "", image = "", sid = "") => {
    const t = unescapeHtml(title ?? "").trim();
    if (!t) return;
    const kind = String(typ || "song");
    const k = `${normText(t)}::${kind.toLowerCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({
      title: t,
      type: kind,
      artist: unescapeHtml(artist || ""),
      image: String(image || ""),
      id: String(sid || ""),
    });
  };

  const artistOf = (item: AnyRec) => String(item.primaryArtists || item.singers || "");

  for (const item of payload?.topQuery?.results ?? []) {
    if (item && typeof item === "object") {
      push(item.title, item.type || "song", artistOf(item), firstImageUrl(item), item.id);
    }
  }
  for (const section of ["songs", "artists", "albums", "playlists"] as const) {
    for (const item of payload?.[section]?.results ?? []) {
      if (item && typeof item === "object") {
        push(
          item.title,
          item.type || section.slice(0, -1),
          artistOf(item),
          firstImageUrl(item),
          item.id
        );
      }
    }
  }
  return out.slice(0, limit);
}

export async function searchTracks(query: string, page = 0, limit = 5): Promise<TrackItem[]> {
  try {
    const data = await jsSearchSongs(query, page, limit);
    const results = Array.isArray(data.results) ? data.results : [];
    return results
      .map((track: AnyRec) => parseSongPayload(track))
      .filter((t: TrackItem | null): t is TrackItem => t !== null);
  } catch {
    return [];
  }
}

export async function searchAlbums(query: string, limit = 6): Promise<AnyRec[]> {
  try {
    const data = await jsSearchAlbums(query, 0, limit);
    return (Array.isArray(data.results) ? data.results : []).map((album: AnyRec) => {
      const primary = Array.isArray(album.artists?.primary) ? album.artists.primary : [];
      const artistName =
        primary.length > 0
          ? primary
              .filter((a: AnyRec) => a?.name)
              .map((a: AnyRec) => String(a.name))
              .join(", ")
          : String(album.artist || "Various Artists");
      return {
        id: String(album.id ?? ""),
        name: unescapeHtml(album.name || album.title || "Unknown Album"),
        artist: unescapeHtml(artistName),
        image: cleanImageUrl(lastUrl(album.image)),
        year: String(album.year ?? ""),
        type: "album",
      };
    });
  } catch {
    return [];
  }
}

export async function searchPlaylists(query: string, limit = 6): Promise<AnyRec[]> {
  try {
    const data = await jsSearchPlaylists(query, 0, limit);
    return (Array.isArray(data.results) ? data.results : []).map((pl: AnyRec) => {
      const descVal = pl.description || (pl.songCount ? `${pl.songCount} songs` : "");
      return {
        id: String(pl.id ?? ""),
        name: unescapeHtml(pl.name || pl.title || "Unknown Playlist"),
        description: unescapeHtml(descVal || "Playlist"),
        image: cleanImageUrl(lastUrl(pl.image)),
        type: "playlist",
      };
    });
  } catch {
    return [];
  }
}

export async function searchArtists(query: string, limit = 6): Promise<AnyRec[]> {
  try {
    const data = await jsSearchArtists(query, 0, limit);
    return (Array.isArray(data.results) ? data.results : []).map((artist: AnyRec) => ({
      id: String(artist.id ?? ""),
      name: unescapeHtml(artist.title || artist.name || ""),
      image: cleanImageUrl(lastUrl(artist.image)),
      type: "artist",
    }));
  } catch {
    return [];
  }
}

export async function getAlbumTracks(albumId: string): Promise<TrackItem[]> {
  try {
    const data = await jsGetAlbumById(albumId);
    const songs = Array.isArray(data?.songs) ? data.songs : [];
    return songs.map(parseSongPayload).filter((t): t is TrackItem => t !== null);
  } catch {
    return [];
  }
}

export async function getPlaylistTracks(playlistId: string): Promise<TrackItem[]> {
  try {
    const data = await jsGetPlaylistById(playlistId);
    const songs = Array.isArray(data?.songs) ? data.songs : [];
    return songs.map(parseSongPayload).filter((t): t is TrackItem => t !== null);
  } catch {
    return [];
  }
}

export async function getDiscoverData(language?: string): Promise<AnyRec> {
  let langPrefix = "";
  if (language && language.trim() && language.trim().toLowerCase() !== "all") {
    const trimmed = language.trim();
    langPrefix = `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1).toLowerCase()} `;
  }

  const [trendingSongs, featuredAlbums, featuredPlaylists, initialNewReleases] =
    await Promise.all([
      searchTracks(`${langPrefix}Top Hits`, 0, 8),
      searchAlbums(`${langPrefix}New Releases`, 6),
      searchPlaylists(`${langPrefix}Hits`, 6),
      searchTracks(`${langPrefix}New 2025`, 0, 8),
    ]);

  const newReleases =
    initialNewReleases.length > 0
      ? initialNewReleases
      : await searchTracks(`${langPrefix}Latest`, 0, 8);

  const topArtists = [
    {
      id: "459320",
      name: "Arijit Singh",
      image: "https://c.saavncdn.com/artists/Arijit_Singh_004_20241118063717_500x500.jpg",
    },
    {
      id: "455130",
      name: "Shreya Ghoshal",
      image: "https://c.saavncdn.com/artists/Shreya_Ghoshal_007_20241101074144_500x500.jpg",
    },
    {
      id: "21718089",
      name: "Atif Aslam",
      image:
        "https://cdn-images.dzcdn.net/images/artist/0ea90444148fff9c11d77f06a344724e/500x500-000000-80-0-0.jpg",
    },
    {
      id: "464932",
      name: "Neha Kakkar",
      image: "https://c.saavncdn.com/artists/Neha_Kakkar_007_20241212115832_500x500.jpg",
    },
    {
      id: "464656",
      name: "Armaan Malik",
      image: "https://c.saavncdn.com/artists/Armaan_Malik_005_20240819091627_500x500.jpg",
    },
    {
      id: "456863",
      name: "Badshah",
      image: "https://c.saavncdn.com/artists/Badshah_006_20241118064015_500x500.jpg",
    },
  ];

  return {
    trending_songs: trendingSongs,
    featured_albums: featuredAlbums,
    featured_playlists: featuredPlaylists,
    new_releases: newReleases,
    top_artists: topArtists,
  };
}

export async function searchAll(query: string): Promise<SearchAllResult> {
  const empty: SearchAllResult = {
    songs: [],
    albums: [],
    playlists: [],
    artists: [],
    topQuery: [],
    sectionsOrder: [],
  };
  try {
    const key = normKey(query);
    const hit = searchCache.get(key);
    if (hit !== undefined) return hit;

    const [acRes, trRes] = await Promise.allSettled([
      getAutocomplete(query),
      searchTracks(query, 0, 10),
    ]);
    const payload = acRes.status === "fulfilled" ? acRes.value : null;
    const tracks = trRes.status === "fulfilled" ? trRes.value : [];

    const results: SearchAllResult = {
      songs: rankSongs(dedupeSongs(tracks), query),
      albums: [],
      playlists: [],
      artists: [],
      topQuery: [],
      sectionsOrder: [],
    };

    if (payload) {
      for (const album of payload.albums?.results ?? []) {
        results.albums.push({
          id: String(album.id ?? ""),
          name: unescapeHtml(album.name || album.title || "Unknown Album"),
          artist: unescapeHtml(album.artist || "Various Artists"),
          image: cleanImageUrl(lastUrl(album.image)),
          year: String(album.year ?? ""),
          type: "album",
        });
      }
      for (const pl of payload.playlists?.results ?? []) {
        results.playlists.push({
          id: String(pl.id ?? ""),
          name: unescapeHtml(pl.name || pl.title || "Unknown Playlist"),
          description: unescapeHtml(pl.description || ""),
          image: cleanImageUrl(lastUrl(pl.image)),
          type: "playlist",
        });
      }
      for (const artist of payload.artists?.results ?? []) {
        results.artists.push({
          id: String(artist.id ?? ""),
          name: unescapeHtml(artist.title || artist.name || ""),
          image: cleanImageUrl(lastUrl(artist.image)),
          type: "artist",
        });
      }
      for (const item of payload.topQuery?.results ?? []) {
        const itemType = item.type;
        if (itemType === "song") {
          const parsed = parseSongPayload(item);
          if (parsed) {
            parsed.type = "song";
            results.topQuery.push(parsed);
          }
        } else if (itemType === "artist") {
          results.topQuery.push({
            id: String(item.id ?? ""),
            name: unescapeHtml(item.title || item.name || ""),
            image: cleanImageUrl(lastUrl(item.image)),
            description: unescapeHtml(item.description || "Artist"),
            type: "artist",
          });
        } else if (itemType === "album") {
          results.topQuery.push({
            id: String(item.id ?? ""),
            name: unescapeHtml(item.title || item.name || ""),
            artist: unescapeHtml(item.artist || item.description || "Various Artists"),
            image: cleanImageUrl(lastUrl(item.image)),
            description: unescapeHtml(item.description || "Album"),
            type: "album",
          });
        } else if (itemType === "playlist") {
          results.topQuery.push({
            id: String(item.id ?? ""),
            name: unescapeHtml(item.title || item.name || ""),
            image: cleanImageUrl(lastUrl(item.image)),
            description: unescapeHtml(item.description || "Playlist"),
            type: "playlist",
          });
        } else {
          results.topQuery.push({
            id: String(item.id ?? ""),
            name: unescapeHtml(item.title || item.name || ""),
            image: cleanImageUrl(lastUrl(item.image)),
            description: unescapeHtml(item.description || itemType || ""),
            type: String(itemType || "unknown"),
          });
        }
      }

      const positions: Array<[keyof Omit<SearchAllResult, "sectionsOrder">, number]> = [];
      for (const sec of ["topQuery", "songs", "albums", "artists", "playlists"] as const) {
        const pos = payload[sec]?.position;
        if (typeof pos === "number") {
          positions.push([sec, pos]);
        }
      }
      positions.sort((a, b) => a[1] - b[1]);
      results.sectionsOrder = positions
        .map(([k]) => k)
        .filter((k) => results[k].length > 0);
    }

    results.albums = dedupeById(results.albums);
    results.playlists = dedupeById(results.playlists);
    results.artists = dedupeById(results.artists);
    results.topQuery = dedupeById(results.topQuery);

    searchCache.set(key, results);
    return results;
  } catch {
    return empty;
  }
}

function parseBio(bioData: unknown): string {
  if (!bioData) return "";
  if (Array.isArray(bioData)) {
    const sorted = [...bioData].sort(
      (a, b) => (Number(a?.sequence) || 0) - (Number(b?.sequence) || 0)
    );
    const paragraphs: string[] = [];
    for (const section of sorted) {
      if (section && typeof section === "object") {
        const text = String((section as AnyRec).text ?? "")
          .trim()
          .replace(/\r\n/g, "\n")
          .replace(/\r/g, "\n");
        const title = String((section as AnyRec).title ?? "").trim();
        if (text) {
          paragraphs.push(
            title && title.toLowerCase() !== "introduction" ? `${title}: ${text}` : text
          );
        }
      } else if (typeof section === "string" && section.trim()) {
        paragraphs.push(section.trim());
      }
    }
    return paragraphs.join("\n\n");
  }
  return String(bioData).trim();
}

export async function getArtistDetails(artistId: string): Promise<AnyRec | null> {
  try {
    const data = await jsGetArtistById(artistId);
    if (!data) return null;
    const topSongs = (Array.isArray(data.topSongs) ? data.topSongs : [])
      .map(parseSongPayload)
      .filter((t): t is TrackItem => t !== null);
    const topAlbums = (Array.isArray(data.topAlbums) ? data.topAlbums : []).map(
      (album: AnyRec) => ({
        id: String(album.id ?? ""),
        name: unescapeHtml(album.name || album.title || "Unknown Album"),
        artist: unescapeHtml(data.name || "Various Artists"),
        image: cleanImageUrl(lastUrl(album.image)),
        year: String(album.year ?? ""),
        type: "album",
      })
    );
    return {
      id: String(data.id || artistId),
      name: unescapeHtml(data.name || "Unknown Artist"),
      image: cleanImageUrl(lastUrl(data.image)),
      follower_count: String(data.followerCount ?? data.fanCount ?? "0"),
      bio: parseBio(data.bio),
      top_songs: topSongs,
      top_albums: topAlbums,
    };
  } catch {
    return null;
  }
}

export async function getSongDetails(trackId: string): Promise<TrackItem | null> {
  try {
    const list = await jsGetSongById(trackId);
    if (list.length > 0) return parseSongPayload(list[0]);
    return null;
  } catch {
    return null;
  }
}

export async function getRecommendations(trackId: string, limit = 20): Promise<TrackItem[]> {
  try {
    let seedName = "";
    let seedAlbum = "";
    let seedArtists: string[] = [];
    let seedMood = "general";

    try {
      const seeds = await jsGetSongById(trackId);
      if (seeds.length > 0) {
        const seed = seeds[0];
        seedName = String(seed.name ?? "");
        seedAlbum =
          seed.album && typeof seed.album === "object" ? String(seed.album.name ?? "") : "";
        seedArtists = (Array.isArray(seed.artists?.primary) ? seed.artists.primary : [])
          .filter((a: AnyRec) => a?.name)
          .map((a: AnyRec) => String(a.name));
        seedMood = detectMood(seedName, seedAlbum);
      }
    } catch {
      // Seed lookup optional
    }

    const suggestions = await jsGetSongSuggestions(trackId, limit);
    const rawRecs: TrackItem[] = suggestions
      .map(parseSongPayload)
      .filter((t): t is TrackItem => t !== null);

    const appendUnique = (items: TrackItem[]) => {
      const ids = new Set(rawRecs.map((r) => r.id));
      for (const ft of items) {
        if (ft.id !== trackId && !ids.has(ft.id)) {
          ids.add(ft.id);
          rawRecs.push(ft);
        }
      }
    };

    if (seedMood !== "general") {
      const matchCount = () => rawRecs.filter((r) => r.mood === seedMood).length;
      if (matchCount() < 6 && seedArtists.length > 0) {
        appendUnique(await searchTracks(`${seedArtists[0]} ${seedMood}`, 0, 10));
      }
      if (matchCount() < 6) {
        const moodTerms: Record<string, string[]> = {
          romantic: ["romantic hits", "love songs", "best romantic songs", "lofi romantic"],
          sad: ["sad songs", "emotional hits", "dard bhare geet"],
          dance: ["party dance hits", "dj remix songs", "dance beats"],
        };
        const list = moodTerms[seedMood] ?? [seedMood];
        const term = list[Math.floor(Math.random() * list.length)];
        appendUnique(await searchTracks(term, 0, 12));
      }
    }

    if (rawRecs.length < 6) {
      const fallbackQuery = seedArtists[0] ? `${seedArtists[0]} songs` : seedName;
      if (fallbackQuery) {
        appendUnique(await searchTracks(fallbackQuery, 0, 12));
      }
    }

    const scored = rawRecs.map((track, index) => {
      let score = 30 - index;
      if (seedMood !== "general" && track.mood === seedMood) score += 25;
      if (
        seedArtists.length > 0 &&
        seedArtists.some((a) => track.artist.toLowerCase().includes(a.toLowerCase()))
      ) {
        score += 8;
      }
      return { score, track };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.track);
  } catch {
    return [];
  }
}
