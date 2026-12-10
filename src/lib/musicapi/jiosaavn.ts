import { fetchWithTimeout, unescapeHtml } from "./cache";

const BASE_URL = "https://www.jiosaavn.com/api.php";
const TIMEOUT_MS = 15000;

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 Edg/134.0.0.0",
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3.1 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3.1 Safari/605.1.15",
];

// Self-contained DES-ECB tables matching jiosaavn.py (key "38346591")
const IP = [
  58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
  62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
  57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
  61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7,
];
const FP = [
  40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
  38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
  36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
  34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25,
];
const E = [
  32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11,
  12, 13, 12, 13, 14, 15, 16, 17, 16, 17, 18, 19, 20, 21, 20, 21,
  22, 23, 24, 25, 24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1,
];
const P = [
  16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
  2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25,
];
const S = [
  [14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7, 0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12, 11, 9, 5, 3, 8, 4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0, 15, 12, 8, 2, 4, 9, 1, 7, 5, 11, 3, 14, 10, 0, 6, 13],
  [15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10, 3, 13, 4, 7, 15, 2, 8, 14, 12, 0, 1, 10, 6, 9, 11, 5, 0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15, 13, 8, 10, 1, 3, 15, 4, 2, 11, 6, 7, 12, 0, 5, 14, 9],
  [10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8, 13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5, 14, 12, 11, 15, 1, 13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7, 1, 10, 13, 0, 6, 9, 8, 7, 4, 15, 14, 3, 11, 5, 2, 12],
  [7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15, 13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2, 12, 1, 10, 14, 9, 10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4, 3, 15, 0, 6, 10, 1, 13, 8, 9, 4, 5, 11, 12, 7, 2, 14],
  [2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9, 14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15, 10, 3, 9, 8, 6, 4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14, 11, 8, 12, 7, 1, 14, 2, 13, 6, 15, 0, 9, 10, 4, 5, 3],
  [12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11, 10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13, 14, 0, 11, 3, 8, 9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6, 4, 3, 2, 12, 9, 5, 15, 10, 11, 14, 1, 7, 6, 0, 8, 13],
  [4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1, 13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5, 12, 2, 15, 8, 6, 1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2, 6, 11, 13, 8, 1, 4, 10, 7, 9, 5, 0, 15, 14, 2, 3, 12],
  [13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7, 1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6, 11, 0, 14, 9, 2, 7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8, 2, 1, 14, 7, 4, 10, 8, 13, 15, 12, 9, 0, 3, 5, 6, 11],
];
const PC1 = [
  57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2,
  59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36, 63, 55, 47, 39,
  31, 23, 15, 7, 62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37,
  29, 21, 13, 5, 28, 20, 12, 4,
];
const PC2 = [
  14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4,
  26, 8, 16, 7, 27, 20, 13, 2, 41, 52, 31, 37, 47, 55, 30, 40,
  51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32,
];
const SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];

function permute(bits: number[], table: number[]): number[] {
  return table.map((i) => bits[i - 1]);
}

function keySchedule(keyBytes: Uint8Array): number[][] {
  const kbits: number[] = [];
  for (const b of keyBytes) {
    for (let i = 7; i >= 0; i--) {
      kbits.push((b >> i) & 1);
    }
  }
  const cd = permute(kbits, PC1);
  let c = cd.slice(0, 28);
  let d = cd.slice(28);
  const subkeys: number[][] = [];
  for (const s of SHIFTS) {
    c = c.slice(s).concat(c.slice(0, s));
    d = d.slice(s).concat(d.slice(0, s));
    subkeys.push(permute(c.concat(d), PC2));
  }
  return subkeys;
}

const DEFAULT_SUBKEYS = keySchedule(Buffer.from("38346591", "utf-8"));

function feistel(r: number[], k: number[]): number[] {
  const e = permute(r, E);
  const x = e.map((a, idx) => a ^ k[idx]);
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const base = i * 6;
    const row = (x[base] << 1) | x[base + 5];
    const col = (x[base + 1] << 3) | (x[base + 2] << 2) | (x[base + 3] << 1) | x[base + 4];
    const v = S[i][row * 16 + col];
    out.push((v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1);
  }
  return permute(out, P);
}

function desBlock(block: Uint8Array, subkeys: number[][]): Buffer {
  const bits: number[] = [];
  for (let i = 0; i < 8; i++) {
    const b = block[i] ?? 0;
    for (let j = 7; j >= 0; j--) {
      bits.push((b >> j) & 1);
    }
  }
  const permuted = permute(bits, IP);
  let l = permuted.slice(0, 32);
  let r = permuted.slice(32);
  for (let i = subkeys.length - 1; i >= 0; i--) {
    const f = feistel(r, subkeys[i]);
    const nextR = l.map((a, idx) => a ^ f[idx]);
    l = r;
    r = nextR;
  }
  const out = permute(r.concat(l), FP);
  const res = Buffer.alloc(8);
  for (let i = 0; i < 8; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) {
      v = (v << 1) | out[i * 8 + j];
    }
    res[i] = v;
  }
  return res;
}

export function desEcbDecrypt(data: Buffer): Buffer {
  if (data.length === 0 || data.length % 8 !== 0) {
    return Buffer.alloc(0);
  }
  const chunks: Buffer[] = [];
  for (let i = 0; i < data.length; i += 8) {
    chunks.push(desBlock(data.subarray(i, i + 8), DEFAULT_SUBKEYS));
  }
  const out = Buffer.concat(chunks);
  if (out.length > 0) {
    const pad = out[out.length - 1];
    if (pad > 0 && pad <= 8) {
      let valid = true;
      for (let i = out.length - pad; i < out.length; i++) {
        if (out[i] !== pad) {
          valid = false;
          break;
        }
      }
      if (valid) return out.subarray(0, out.length - pad);
    }
  }
  return out;
}

export interface QualityLink {
  quality: string;
  url: string;
}

export function createDownloadLinks(encryptedMediaUrl: unknown): QualityLink[] {
  if (!encryptedMediaUrl || typeof encryptedMediaUrl !== "string") return [];
  try {
    const decrypted = desEcbDecrypt(Buffer.from(encryptedMediaUrl, "base64")).toString("utf-8");
    if (!decrypted) return [];
    const qualities: Array<[string, string]> = [
      ["_12", "12kbps"],
      ["_48", "48kbps"],
      ["_96", "96kbps"],
      ["_160", "160kbps"],
      ["_320", "320kbps"],
    ];
    return qualities.map(([qid, bitrate]) => ({
      quality: bitrate,
      url: decrypted.replace("_96", qid),
    }));
  } catch {
    return [];
  }
}

export function createImageLinks(link: unknown): QualityLink[] {
  if (!link || typeof link !== "string") return [];
  const qualities = ["50x50", "150x150", "500x500"];
  return qualities.map((q) => ({
    quality: q,
    url: link.replace(/150x150|50x50/g, q).replace("http://", "https://"),
  }));
}

type AnyRec = Record<string, any>;

async function callApi(
  call: string,
  params: Record<string, string | number>,
  ctx = "web6dot0"
): Promise<AnyRec> {
  const ua = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  const resp = await fetchWithTimeout(BASE_URL, {
    params: {
      __call: call,
      _format: "json",
      _marker: "0",
      api_version: "4",
      ctx,
      ...params,
    },
    headers: {
      "Content-Type": "application/json",
      "User-Agent": ua,
    },
    timeoutMs: TIMEOUT_MS,
  });
  if (!resp.ok) {
    throw new Error(`JioSaavn HTTP ${resp.status}`);
  }
  const text = await resp.text();
  return JSON.parse(text) as AnyRec;
}

function toInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : null;
}

function isRec(v: unknown): v is AnyRec {
  return Boolean(v && typeof v === "object" && !Array.isArray(v));
}

export function createArtistMapPayload(artist: unknown): AnyRec | null {
  if (!isRec(artist)) return null;
  return {
    id: artist.id ?? null,
    name: unescapeHtml(artist.name ?? ""),
    role: artist.role ?? null,
    image: createImageLinks(artist.image ?? ""),
    type: artist.type ?? null,
    url: artist.perma_url ?? null,
  };
}

function artistList(items: unknown): AnyRec[] | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  return items.map(createArtistMapPayload).filter((x): x is AnyRec => x !== null);
}

export function createSongPayload(song: unknown): AnyRec | null {
  if (!isRec(song)) return null;
  const more = isRec(song.more_info) ? song.more_info : {};
  const artistMap = isRec(more.artistMap) ? more.artistMap : {};
  return {
    id: song.id ?? null,
    name: unescapeHtml(song.title ?? ""),
    type: song.type ?? null,
    year: song.year || null,
    releaseDate: more.release_date || null,
    duration: toInt(more.duration),
    label: more.label || null,
    explicitContent: song.explicit_content === "1",
    playCount: toInt(song.play_count),
    language: song.language ?? null,
    hasLyrics: more.has_lyrics === "true",
    lyricsId: more.lyrics_id || null,
    url: song.perma_url ?? null,
    copyright: more.copyright_text || null,
    album: {
      id: more.album_id || null,
      name: more.album || null,
      url: more.album_url || null,
    },
    artists: {
      primary: artistList(artistMap.primary_artists),
      featured: artistList(artistMap.featured_artists),
      all: artistList(artistMap.artists),
    },
    image: createImageLinks(song.image ?? ""),
    downloadUrl: createDownloadLinks(more.encrypted_media_url),
  };
}

export function createAlbumPayload(album: unknown): AnyRec | null {
  if (!isRec(album)) return null;
  const more = isRec(album.more_info) ? album.more_info : {};
  const artistMap = isRec(more.artistMap) ? more.artistMap : {};
  const songs = Array.isArray(album.list) ? album.list : null;
  return {
    id: album.id ?? null,
    name: unescapeHtml(album.title ?? ""),
    description: unescapeHtml(album.header_desc ?? ""),
    type: album.type ?? null,
    year: toInt(album.year),
    playCount: toInt(album.play_count),
    language: album.language ?? null,
    explicitContent: album.explicit_content === "1",
    url: album.perma_url ?? null,
    songCount: toInt(more.song_count),
    artists: {
      primary: artistList(artistMap.primary_artists),
      featured: artistList(artistMap.featured_artists),
      all: artistList(artistMap.artists),
    },
    image: createImageLinks(album.image ?? ""),
    songs: songs
      ? songs.map(createSongPayload).filter((x): x is AnyRec => x !== null)
      : null,
  };
}

export function createPlaylistPayload(playlist: unknown): AnyRec | null {
  if (!isRec(playlist)) return null;
  const more = isRec(playlist.more_info) ? playlist.more_info : {};
  const songs = Array.isArray(playlist.list) ? playlist.list : null;
  return {
    id: playlist.id ?? null,
    name: unescapeHtml(playlist.title ?? ""),
    description: unescapeHtml(playlist.header_desc ?? ""),
    type: playlist.type ?? null,
    year: toInt(playlist.year),
    playCount: toInt(playlist.play_count),
    language: playlist.language ?? null,
    explicitContent: playlist.explicit_content === "1",
    url: playlist.perma_url ?? null,
    songCount: toInt(playlist.list_count),
    artists: artistList(more.artists),
    image: createImageLinks(playlist.image ?? ""),
    songs: songs
      ? songs.map(createSongPayload).filter((x): x is AnyRec => x !== null)
      : null,
  };
}

function tryJsonParse(val: unknown): unknown {
  if (typeof val === "string" && val.trim()) {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}

export function createArtistPayload(artist: unknown): AnyRec | null {
  if (!isRec(artist)) return null;
  const bio = tryJsonParse(artist.bio);
  const topSongs = Array.isArray(artist.topSongs) ? artist.topSongs : null;
  const topAlbums = Array.isArray(artist.topAlbums) ? artist.topAlbums : null;
  const singles = Array.isArray(artist.singles) ? artist.singles : null;
  const similar = Array.isArray(artist.similarArtists) ? artist.similarArtists : null;
  const similarPayload = similar
    ? similar.filter(isRec).map((s) => ({
        id: s.id ?? null,
        name: s.name ?? null,
        url: s.perma_url ?? null,
        image: createImageLinks(s.image_url ?? ""),
        languages: tryJsonParse(s.languages),
        wiki: s.wiki ?? null,
        dob: s.dob ?? null,
        fb: s.fb ?? null,
        twitter: s.twitter ?? null,
        isRadioPresent: s.isRadioPresent ?? null,
        type: s.type ?? null,
        dominantType: s.dominantType ?? null,
        aka: s.aka ?? null,
        bio: tryJsonParse(s.bio),
        similarArtists: tryJsonParse(s.similar),
      }))
    : null;

  return {
    id: artist.artistId || artist.id || null,
    name: artist.name ?? null,
    url: (isRec(artist.urls) ? artist.urls.overview : null) || artist.perma_url || null,
    type: artist.type ?? null,
    followerCount: toInt(artist.follower_count),
    fanCount: artist.fan_count ?? null,
    isVerified: artist.isVerified ?? null,
    dominantLanguage: artist.dominantLanguage ?? null,
    dominantType: artist.dominantType ?? null,
    bio,
    dob: artist.dob ?? null,
    fb: artist.fb ?? null,
    twitter: artist.twitter ?? null,
    wiki: artist.wiki ?? null,
    availableLanguages: artist.availableLanguages ?? null,
    isRadioPresent: artist.isRadioPresent ?? null,
    image: createImageLinks(artist.image ?? ""),
    topSongs: topSongs
      ? topSongs.map(createSongPayload).filter((x): x is AnyRec => x !== null)
      : null,
    topAlbums: topAlbums
      ? topAlbums.map(createAlbumPayload).filter((x): x is AnyRec => x !== null)
      : null,
    singles: singles
      ? singles.map(createSongPayload).filter((x): x is AnyRec => x !== null)
      : null,
    similarArtists: similarPayload,
  };
}

export async function jsSearchSongs(query: string, page = 0, limit = 5): Promise<AnyRec> {
  const data = await callApi("search.getResults", { q: query, p: page, n: limit });
  const raw = Array.isArray(data.results) ? data.results : [];
  const results = raw.map(createSongPayload).filter((x): x is AnyRec => x !== null);
  return { total: data.total, start: data.start, results: results.slice(0, limit) };
}

export async function jsSearchAlbums(query: string, page = 0, limit = 6): Promise<AnyRec> {
  const data = await callApi("search.getAlbumResults", { q: query, p: page, n: limit });
  const results = (Array.isArray(data.results) ? data.results : []).filter(isRec).map((item) => {
    const more = isRec(item.more_info) ? item.more_info : {};
    const amap = isRec(more.artistMap) ? more.artistMap : {};
    return {
      id: item.id ?? null,
      name: item.title ?? null,
      description: item.header_desc ?? null,
      url: item.perma_url ?? null,
      year: toInt(item.year),
      type: item.type ?? null,
      playCount: toInt(item.play_count),
      language: item.language ?? null,
      explicitContent: item.explicit_content === "1",
      artists: {
        primary: artistList(amap.primary_artists),
        featured: artistList(amap.featured_artists),
        all: artistList(amap.artists),
      },
      image: createImageLinks(item.image ?? ""),
    };
  });
  return { total: toInt(data.total), start: toInt(data.start), results };
}

export async function jsSearchArtists(query: string, page = 0, limit = 6): Promise<AnyRec> {
  const data = await callApi("search.getArtistResults", { q: query, p: page, n: limit });
  const raw = Array.isArray(data.results) ? data.results : [];
  const results = raw.map(createArtistMapPayload).filter((x): x is AnyRec => x !== null);
  return { total: data.total, start: data.start, results: results.slice(0, limit) };
}

export async function jsSearchPlaylists(query: string, page = 0, limit = 6): Promise<AnyRec> {
  const data = await callApi("search.getPlaylistResults", { q: query, p: page, n: limit });
  const results = (Array.isArray(data.results) ? data.results : []).filter(isRec).map((item) => {
    const more = isRec(item.more_info) ? item.more_info : {};
    return {
      id: item.id ?? null,
      name: item.title ?? null,
      type: item.type ?? null,
      image: createImageLinks(item.image ?? ""),
      url: item.perma_url ?? null,
      songCount: toInt(more.song_count),
      language: more.language ?? null,
      explicitContent: item.explicit_content === "1",
    };
  });
  return { total: toInt(data.total), start: toInt(data.start), results };
}

function acSection(section: unknown): { results: AnyRec[]; position: number | null } {
  if (!isRec(section)) return { results: [], position: null };
  return {
    results: Array.isArray(section.data) ? section.data.filter(isRec) : [],
    position: typeof section.position === "number" ? section.position : toInt(section.position),
  };
}

export async function jsSearchAll(query: string): Promise<AnyRec> {
  const data = await callApi("autocomplete.get", { query });
  if (!isRec(data)) throw new Error(`no results found for ${query}`);

  const mapTop = (items: AnyRec[]) =>
    items.map((item) => {
      const more = isRec(item.more_info) ? item.more_info : {};
      return {
        id: item.id ?? null,
        title: item.title ?? null,
        image: createImageLinks(item.image ?? ""),
        album: more.album ?? null,
        url: item.perma_url ?? null,
        type: item.type ?? null,
        language: more.language ?? null,
        description: item.description ?? null,
        primaryArtists: more.primary_artists ?? null,
        singers: more.singers ?? null,
      };
    });

  const mapAlbums = (items: AnyRec[]) =>
    items.map((item) => {
      const more = isRec(item.more_info) ? item.more_info : {};
      return {
        id: item.id ?? null,
        title: item.title ?? null,
        image: createImageLinks(item.image ?? ""),
        artist: more.music ?? null,
        url: item.perma_url ?? null,
        type: item.type ?? null,
        description: item.description ?? null,
        year: more.year ?? null,
        songIds: more.song_pids ?? null,
        language: more.language ?? null,
      };
    });

  const mapArtists = (items: AnyRec[]) =>
    items.map((item) => ({
      id: item.id ?? null,
      title: item.title ?? null,
      image: createImageLinks(item.image ?? ""),
      type: item.type ?? null,
      description: item.description ?? null,
      position: item.position ?? null,
    }));

  const mapPlaylists = (items: AnyRec[]) =>
    items.map((item) => {
      const more = isRec(item.more_info) ? item.more_info : {};
      return {
        id: item.id ?? null,
        title: item.title ?? null,
        image: createImageLinks(item.image ?? ""),
        url: item.perma_url ?? null,
        type: item.type ?? null,
        language: more.language ?? null,
        description: item.description ?? null,
      };
    });

  const top = acSection(data.topquery);
  const songs = acSection(data.songs);
  const albums = acSection(data.albums);
  const artists = acSection(data.artists);
  const playlists = acSection(data.playlists);

  return {
    topQuery: { results: mapTop(top.results), position: top.position },
    songs: { results: mapTop(songs.results), position: songs.position },
    albums: { results: mapAlbums(albums.results), position: albums.position },
    artists: { results: mapArtists(artists.results), position: artists.position },
    playlists: { results: mapPlaylists(playlists.results), position: playlists.position },
  };
}

export async function jsGetSongById(songId: string): Promise<AnyRec[]> {
  const data = await callApi("song.getDetails", { pids: songId });
  const songs = Array.isArray(data.songs) ? data.songs : [];
  return songs.map(createSongPayload).filter((x): x is AnyRec => x !== null);
}

export async function jsGetAlbumById(albumId: string): Promise<AnyRec | null> {
  return createAlbumPayload(await callApi("content.getAlbumDetails", { albumid: albumId }));
}

export async function jsGetPlaylistById(
  playlistId: string,
  limit = 50,
  page = 0
): Promise<AnyRec | null> {
  const payload = createPlaylistPayload(
    await callApi("playlist.getDetails", { listid: playlistId, n: limit, p: page })
  );
  if (!payload) return null;
  const songs = Array.isArray(payload.songs) ? payload.songs : [];
  return {
    ...payload,
    songCount: songs.length || payload.songCount,
    songs: songs.slice(0, limit),
  };
}

export async function jsGetArtistById(
  artistId: string,
  page = 0,
  songCount = 10,
  albumCount = 10,
  sortBy = "popularity",
  sortOrder = "desc"
): Promise<AnyRec | null> {
  return createArtistPayload(
    await callApi("artist.getArtistPageDetails", {
      artistId,
      n_song: songCount,
      n_album: albumCount,
      page,
      sort_order: sortOrder,
      category: sortBy,
    })
  );
}

export async function jsGetSongSuggestions(songId: string, limit = 20): Promise<AnyRec[]> {
  try {
    const station = await callApi(
      "webradio.createEntityStation",
      { entity_id: JSON.stringify([songId]), entity_type: "queue" },
      "android"
    );
    const stationId = isRec(station) ? station.stationid : null;
    if (!stationId) return [];
    const data = await callApi(
      "webradio.getSong",
      { stationid: String(stationId), k: limit },
      "android"
    );
    if (!isRec(data)) return [];
    const out: AnyRec[] = [];
    for (const [k, element] of Object.entries(data)) {
      if (k === "stationid") continue;
      if (isRec(element) && element.song) {
        const payload = createSongPayload(element.song);
        if (payload) out.push(payload);
      }
    }
    return out.slice(0, limit);
  } catch {
    return [];
  }
}
