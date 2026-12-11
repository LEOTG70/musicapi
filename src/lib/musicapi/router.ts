import { NextRequest } from "next/server";
import { fetchWithTimeout, withSoftTimeout } from "@/lib/musicapi/cache";
import {
  gaanaGetAlbumTracks,
  gaanaGetArtistDetails,
  gaanaGetPlaylistTracks,
  gaanaGetRecommendations,
  gaanaGetStreamInfo,
  gaanaGetTrackDetails,
  gaanaSearchAll,
  gaanaSearchTracks,
  gaanaSuggestItems,
} from "@/lib/musicapi/gaana";
import { getLyricsWithFallback } from "@/lib/musicapi/lyrics";
import {
  getAlbumTracks,
  getArtistDetails,
  getDiscoverData,
  getPlaylistTracks,
  getRecommendations,
  getSongDetails,
  mergeSongs,
  searchAll,
  searchTracks,
  suggestItems,
  type SearchAllResult,
} from "@/lib/musicapi/music-api";
import {
  getYoutubeAudioStreamById,
  matchSoundCloudFull,
} from "@/lib/musicapi/full-audio";
import {
  appleBrowse,
  appleCharts,
  appleFullAudio,
  appleGenreCharts,
  appleGetAlbumTracks,
  appleGetArtist,
  appleGetTrack,
  appleRadioNowPlaying,
  appleRadioStation,
  appleRadioStations,
  appleRadioStreamUrl,
  appleSearchAll,
  appleSearchTracks,
  InvalidUrlError,
  NotFoundError,
  resolveMusicUrl,
  scGetArtist,
  scGetPlaylistTracks,
  scGetStreamUrl,
  scGetTrack,
  scResolveTranscodingUrl,
  scSearchRawTracks,
  scSearchTracks,
  UnsupportedKindError,
  UpstreamError,
} from "@/lib/musicapi/resolver";
import {
  spotifyGetAlbumTracks,
  spotifyGetArtistDetails,
  spotifyGetCharts,
  spotifyGetFullAudioUrl,
  spotifyGetPlaylist,
  spotifyGetRecommendations,
  spotifyGetTrackDetails,
  spotifySearchAll,
  spotifySearchTracks,
  spotifySuggestItems,
} from "@/lib/musicapi/spotify";
import { withCors } from "@/lib/musicapi/cors";
import { logApiRequest } from "@/lib/musicapi/stats";
import { resolveVideo, resolveVideoById } from "@/lib/musicapi/video";

const VALID_SOURCES = new Set([
  "jiosaavn",
  "spotify",
  "gaana",
  "apple",
  "soundcloud",
  "both",
]);

const EMPTY_SEARCH: SearchAllResult = {
  songs: [],
  albums: [],
  playlists: [],
  artists: [],
  topQuery: [],
  sectionsOrder: [],
};

const isSpotifyId = (sid: string) => sid.startsWith("sp:");
const isGaanaId = (sid: string) => sid.startsWith("ga:");
const isAppleId = (sid: string) => sid.startsWith("am:");
const isSoundcloudId = (sid: string) => sid.startsWith("sc:");

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function redirect(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

async function dispatch(
  slug: string[],
  req: NextRequest
): Promise<{ endpoint: string; response: Response }> {
  const sp = req.nextUrl.searchParams;
  const s0 = slug[0] ?? "";
  const s1 = slug[1] ?? "";
  const s2 = slug[2] ?? "";
  const s3 = slug[3] ?? "";

  // GET /api/discover
  if (slug.length === 1 && s0 === "discover") {
    const language = sp.get("language") || "";
    const source = sp.get("source") || "both";
    const [data, spCharts] = await Promise.all([
      getDiscoverData(language),
      source === "spotify" || source === "both"
        ? withSoftTimeout(spotifyGetCharts(), 5000, [])
        : Promise.resolve(undefined),
    ]);
    if (spCharts !== undefined) {
      data.spotify_charts = spCharts;
    }
    return { endpoint: "/api/discover", response: json(data) };
  }

  // GET /api/search
  if (slug.length === 1 && s0 === "search") {
    const query = sp.get("query") || "";
    if (!query) {
      return {
        endpoint: "/api/search",
        response: json({ error: "Query parameter is required" }, 400),
      };
    }
    const source = sp.get("source") || "both";
    if (!VALID_SOURCES.has(source)) {
      return {
        endpoint: "/api/search",
        response: json(
          { error: "source must be jiosaavn, spotify, gaana, apple, soundcloud or both" },
          400
        ),
      };
    }
    if (source === "spotify") {
      return { endpoint: "/api/search", response: json(await spotifySearchAll(query)) };
    }
    if (source === "gaana") {
      return { endpoint: "/api/search", response: json(await gaanaSearchAll(query)) };
    }
    if (source === "apple") {
      return { endpoint: "/api/search", response: json(await appleSearchAll(query, 10)) };
    }
    if (source === "soundcloud") {
      const tracks = await scSearchTracks(query, 10);
      return {
        endpoint: "/api/search",
        response: json({
          songs: tracks,
          albums: [],
          playlists: [],
          artists: [],
          topQuery: tracks.length ? [{ ...tracks[0], type: "song" }] : [],
          sectionsOrder: tracks.length ? ["topQuery", "songs"] : [],
        }),
      };
    }
    if (source === "jiosaavn") {
      return { endpoint: "/api/search", response: json(await searchAll(query)) };
    }

    const [js, spRes, ga] = await Promise.all([
      withSoftTimeout(searchAll(query), 8000, EMPTY_SEARCH),
      withSoftTimeout(spotifySearchAll(query), 6000, EMPTY_SEARCH),
      withSoftTimeout(gaanaSearchAll(query), 6000, EMPTY_SEARCH),
    ]);
    return {
      endpoint: "/api/search",
      response: json({
        songs: mergeSongs([...spRes.songs, ...ga.songs, ...js.songs], query),
        albums: [...spRes.albums, ...ga.albums, ...js.albums],
        playlists: [...spRes.playlists, ...ga.playlists, ...js.playlists],
        artists: [...spRes.artists, ...ga.artists, ...js.artists],
        topQuery: [...spRes.topQuery, ...ga.topQuery, ...js.topQuery],
        sectionsOrder:
          js.sectionsOrder.length > 0
            ? js.sectionsOrder
            : spRes.sectionsOrder.length > 0
              ? spRes.sectionsOrder
              : ga.sectionsOrder,
      }),
    };
  }

  // GET /api/search/songs
  if (slug.length === 2 && s0 === "search" && s1 === "songs") {
    const query = sp.get("query") || "";
    if (!query) {
      return {
        endpoint: "/api/search/songs",
        response: json({ error: "Query parameter is required" }, 400),
      };
    }
    const source = sp.get("source") || "both";
    if (!VALID_SOURCES.has(source)) {
      return {
        endpoint: "/api/search/songs",
        response: json(
          { error: "source must be jiosaavn, spotify, gaana, apple, soundcloud or both" },
          400
        ),
      };
    }
    const rawLimit = Number.parseInt(sp.get("limit") || "10", 10);
    const limit = Math.max(1, Math.min(Number.isFinite(rawLimit) ? rawLimit : 10, 20));
    if (source === "spotify") {
      return {
        endpoint: "/api/search/songs",
        response: json(await spotifySearchTracks(query, limit)),
      };
    }
    if (source === "gaana") {
      return {
        endpoint: "/api/search/songs",
        response: json(await gaanaSearchTracks(query, limit)),
      };
    }
    if (source === "apple") {
      return {
        endpoint: "/api/search/songs",
        response: json(await appleSearchTracks(query, limit)),
      };
    }
    if (source === "soundcloud") {
      return {
        endpoint: "/api/search/songs",
        response: json(await scSearchTracks(query, limit)),
      };
    }
    if (source === "jiosaavn") {
      return {
        endpoint: "/api/search/songs",
        response: json(await searchTracks(query, 0, limit)),
      };
    }
    const [js, spRes, ga] = await Promise.all([
      withSoftTimeout(searchTracks(query, 0, limit), 8000, []),
      withSoftTimeout(spotifySearchTracks(query, limit), 6000, []),
      withSoftTimeout(gaanaSearchTracks(query, limit), 6000, []),
    ]);
    return {
      endpoint: "/api/search/songs",
      response: json(mergeSongs([...spRes, ...ga, ...js], query)),
    };
  }

  // GET /api/suggest
  if (slug.length === 1 && s0 === "suggest") {
    const query = sp.get("query") || "";
    if (!query) return { endpoint: "/api/suggest", response: json([]) };
    const source = sp.get("source") || "both";
    try {
      if (source === "spotify") {
        return { endpoint: "/api/suggest", response: json(await spotifySuggestItems(query, 7)) };
      }
      if (source === "gaana") {
        return { endpoint: "/api/suggest", response: json(await gaanaSuggestItems(query, 7)) };
      }
      if (source === "both") {
        const [spRes, ga, js] = await Promise.all([
          withSoftTimeout(spotifySuggestItems(query, 3), 3500, []),
          withSoftTimeout(gaanaSuggestItems(query, 2), 3500, []),
          withSoftTimeout(suggestItems(query, 7), 4000, []),
        ]);
        return {
          endpoint: "/api/suggest",
          response: json([...spRes, ...ga, ...js].slice(0, 7)),
        };
      }
      return { endpoint: "/api/suggest", response: json(await suggestItems(query, 7)) };
    } catch {
      return { endpoint: "/api/suggest", response: json([]) };
    }
  }

  // GET /api/songs/<song_id>
  if (slug.length >= 2 && s0 === "songs") {
    const songId = slug.slice(1).join("/");
    const data = isSpotifyId(songId)
      ? await spotifyGetTrackDetails(songId)
      : isGaanaId(songId)
        ? await gaanaGetTrackDetails(songId)
        : isAppleId(songId)
          ? await appleGetTrack(songId)
          : isSoundcloudId(songId)
            ? await scGetTrack(songId)
            : await getSongDetails(songId);
    return {
      endpoint: "/api/songs/<song_id>",
      response: data ? json(data) : json({ error: "Song not found" }, 404),
    };
  }

  // GET /api/albums/<album_id>
  if (slug.length >= 2 && s0 === "albums") {
    const albumId = slug.slice(1).join("/");
    const data = isSpotifyId(albumId)
      ? await spotifyGetAlbumTracks(albumId)
      : isGaanaId(albumId)
        ? await gaanaGetAlbumTracks(albumId)
        : isAppleId(albumId)
          ? await appleGetAlbumTracks(albumId)
          : await getAlbumTracks(albumId);
    return { endpoint: "/api/albums/<album_id>", response: json(data) };
  }

  // GET /api/playlists/<playlist_id>
  if (slug.length >= 2 && s0 === "playlists") {
    const playlistId = slug.slice(1).join("/");
    if (isAppleId(playlistId)) {
      return {
        endpoint: "/api/playlists/<playlist_id>",
        response: json(
          {
            error:
              "Apple Music playlists need the official MusicKit API (paid Apple developer token)",
          },
          501
        ),
      };
    }
    const data = isSpotifyId(playlistId)
      ? await spotifyGetPlaylist(playlistId)
      : isGaanaId(playlistId)
        ? await gaanaGetPlaylistTracks(playlistId)
        : isSoundcloudId(playlistId)
          ? await scGetPlaylistTracks(playlistId)
          : await getPlaylistTracks(playlistId);
    return { endpoint: "/api/playlists/<playlist_id>", response: json(data) };
  }

  // GET /api/artists/<artist_id>
  if (slug.length >= 2 && s0 === "artists") {
    const artistId = slug.slice(1).join("/");
    const data = isSpotifyId(artistId)
      ? await spotifyGetArtistDetails(artistId)
      : isGaanaId(artistId)
        ? await gaanaGetArtistDetails(artistId)
        : isAppleId(artistId)
          ? await appleGetArtist(artistId)
          : isSoundcloudId(artistId)
            ? await scGetArtist(artistId)
            : await getArtistDetails(artistId);
    return {
      endpoint: "/api/artists/<artist_id>",
      response: data ? json(data) : json({ error: "Artist not found" }, 404),
    };
  }

  // GET /api/recommendations/<track_id>
  if (slug.length >= 2 && s0 === "recommendations") {
    const trackId = slug.slice(1).join("/");
    const data = isSpotifyId(trackId)
      ? await spotifyGetRecommendations(trackId)
      : isGaanaId(trackId)
        ? await gaanaGetRecommendations(trackId)
        : await getRecommendations(trackId);
    return { endpoint: "/api/recommendations/<track_id>", response: json(data) };
  }

  // GAANA routes: /api/gaana/*
  if (s0 === "gaana") {
    const rest = slug.slice(2).join("/");
    if (s1 === "search") {
      const q = sp.get("query") || "";
      if (!q) {
        return {
          endpoint: "/api/gaana/search",
          response: json({ error: "Query parameter is required" }, 400),
        };
      }
      return { endpoint: "/api/gaana/search", response: json(await gaanaSearchAll(q)) };
    }
    if (s1 === "track" && rest) {
      const data = await gaanaGetTrackDetails(rest);
      return {
        endpoint: "/api/gaana/track/<track_id>",
        response: data ? json(data) : json({ error: "Track not found" }, 404),
      };
    }
    if (s1 === "albums" && rest) {
      return {
        endpoint: "/api/gaana/albums/<album_id>",
        response: json(await gaanaGetAlbumTracks(rest)),
      };
    }
    if (s1 === "playlists" && rest) {
      return {
        endpoint: "/api/gaana/playlists/<playlist_id>",
        response: json(await gaanaGetPlaylistTracks(rest)),
      };
    }
    if (s1 === "artists" && rest) {
      const data = await gaanaGetArtistDetails(rest);
      return {
        endpoint: "/api/gaana/artists/<artist_id>",
        response: data ? json(data) : json({ error: "Artist not found" }, 404),
      };
    }
    if (s1 === "recommendations" && rest) {
      return {
        endpoint: "/api/gaana/recommendations/<track_id>",
        response: json(await gaanaGetRecommendations(rest)),
      };
    }
    if (s1 === "stream" && rest) {
      const data = await gaanaGetStreamInfo(rest);
      return {
        endpoint: "/api/gaana/stream/<track_id>",
        response: data ? json(data) : json({ error: "Track not found" }, 404),
      };
    }
  }

  // AUDIO PROXY (streams IP-locked YouTube audio URLs with Range support): /api/audio/proxy?id=
  if (slug.length === 2 && s0 === "audio" && s1 === "proxy") {
    const vid = (sp.get("id") || "").trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) {
      return {
        endpoint: "/api/audio/proxy",
        response: json({ error: "Valid 11-character video id is required" }, 400),
      };
    }
    const audio = await getYoutubeAudioStreamById(vid);
    if (!audio?.url) {
      return {
        endpoint: "/api/audio/proxy",
        response: json({ error: "Audio stream unavailable" }, 404),
      };
    }
    const fwdHeaders: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    };
    const range = req.headers.get("range");
    if (range) fwdHeaders.Range = range;

    const upstream = await fetchWithTimeout(audio.url, {
      headers: fwdHeaders,
      timeoutMs: 30000,
    });
    if ((!upstream.ok && upstream.status !== 206) || !upstream.body) {
      return {
        endpoint: "/api/audio/proxy",
        response: json({ error: "Upstream audio fetch failed" }, 502),
      };
    }
    const respHeaders = new Headers();
    respHeaders.set("Content-Type", upstream.headers.get("content-type") || audio.mimeType);
    const len = upstream.headers.get("content-length");
    if (len) respHeaders.set("Content-Length", len);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) respHeaders.set("Content-Range", contentRange);
    respHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
    respHeaders.set("Cache-Control", "private, max-age=300");

    return {
      endpoint: "/api/audio/proxy",
      response: new Response(upstream.body, {
        status: upstream.status,
        headers: respHeaders,
      }),
    };
  }

  // VIDEO routes: /api/video/*
  if (s0 === "video") {
    if (s1 === "resolve") {
      const title = sp.get("title") || "";
      const artist = sp.get("artist") || "";
      if (!title) {
        return {
          endpoint: "/api/video/resolve",
          response: json({ error: "title parameter is required" }, 400),
        };
      }
      const data = await resolveVideo(title, artist);
      return {
        endpoint: "/api/video/resolve",
        response: data ? json(data) : json({ error: "No playable video found" }, 404),
      };
    }
    if (s1 === "stream") {
      const vid = sp.get("id") || "";
      const kind = sp.get("kind") || "video";
      const qRaw = sp.get("quality");
      const quality = qRaw ? Number.parseInt(qRaw, 10) : null;
      const data = vid ? await resolveVideoById(vid) : null;
      if (!data) {
        return {
          endpoint: "/api/video/stream",
          response: json({ error: "Video not found" }, 404),
        };
      }
      if (kind === "audio") {
        return { endpoint: "/api/video/stream", response: redirect(data.audio.url) };
      }
      const fmt = quality ? data.video.find((v) => v.height === quality) : undefined;
      return {
        endpoint: "/api/video/stream",
        response: redirect(fmt ? fmt.url : data.best_video_url),
      };
    }
  }

  // SPOTIFY routes: /api/spotify/*
  if (s0 === "spotify") {
    const rest = slug.slice(2).join("/");
    if (s1 === "search") {
      const q = sp.get("query") || "";
      if (!q) {
        return {
          endpoint: "/api/spotify/search",
          response: json({ error: "Query parameter is required" }, 400),
        };
      }
      return { endpoint: "/api/spotify/search", response: json(await spotifySearchAll(q)) };
    }
    if (s1 === "track" && rest) {
      const data = await spotifyGetTrackDetails(rest);
      return {
        endpoint: "/api/spotify/track/<track_id>",
        response: data ? json(data) : json({ error: "Track not found" }, 404),
      };
    }
    if (s1 === "albums" && rest) {
      return {
        endpoint: "/api/spotify/albums/<album_id>",
        response: json(await spotifyGetAlbumTracks(rest)),
      };
    }
    if (s1 === "playlists" && rest) {
      return {
        endpoint: "/api/spotify/playlists/<playlist_id>",
        response: json(await spotifyGetPlaylist(rest)),
      };
    }
    if (s1 === "artists" && rest) {
      const data = await spotifyGetArtistDetails(rest);
      return {
        endpoint: "/api/spotify/artists/<artist_id>",
        response: data ? json(data) : json({ error: "Artist not found" }, 404),
      };
    }
    if (s1 === "charts") {
      return { endpoint: "/api/spotify/charts", response: json(await spotifyGetCharts()) };
    }
    if (s1 === "recommendations" && rest) {
      return {
        endpoint: "/api/spotify/recommendations/<track_id>",
        response: json(await spotifyGetRecommendations(rest)),
      };
    }
    if (s1 === "full-audio" && rest) {
      if (process.env.SPOTIFY_FULL_AUDIO === "0") {
        return {
          endpoint: "/api/spotify/full-audio/<track_id>",
          response: json({ error: "Full audio disabled", preview_only: true }, 501),
        };
      }
      const res = await spotifyGetFullAudioUrl(rest, (seed) =>
        matchSoundCloudFull(seed, scSearchRawTracks, scResolveTranscodingUrl)
      );
      if (res) {
        return { endpoint: "/api/spotify/full-audio/<track_id>", response: json(res) };
      }
      const track = await spotifyGetTrackDetails(rest);
      return {
        endpoint: "/api/spotify/full-audio/<track_id>",
        response: json(
          { error: "Full audio unavailable", preview_url: track?.preview_url || "" },
          404
        ),
      };
    }
  }

  // LINK RESOLVER: GET /api/resolve?url=
  if (slug.length === 1 && s0 === "resolve") {
    const url = sp.get("url") || "";
    if (!url) {
      return {
        endpoint: "/api/resolve",
        response: json({ error: "url parameter is required" }, 400),
      };
    }
    return { endpoint: "/api/resolve", response: json(await resolveMusicUrl(url)) };
  }

  // APPLE MUSIC routes: /api/apple/*
  if (s0 === "apple") {
    const rest = slug.slice(2).join("/");
    if (s1 === "full-audio" && rest) {
      const res = await appleFullAudio(rest);
      if (res) return { endpoint: "/api/apple/full-audio/<track_id>", response: json(res) };
      const track = await appleGetTrack(rest);
      return {
        endpoint: "/api/apple/full-audio/<track_id>",
        response: json(
          { error: "Full audio unavailable", preview_url: track?.preview_url || "" },
          404
        ),
      };
    }
    if (s1 === "search") {
      const q = sp.get("query") || "";
      if (!q) {
        return {
          endpoint: "/api/apple/search",
          response: json({ error: "Query parameter is required" }, 400),
        };
      }
      const rawLim = Number.parseInt(sp.get("limit") || "10", 10);
      const limit = Math.max(1, Math.min(Number.isFinite(rawLim) ? rawLim : 10, 25));
      return {
        endpoint: "/api/apple/search",
        response: json(await appleSearchAll(q, limit)),
      };
    }
    if (s1 === "charts") {
      const kind = sp.get("kind") || "songs";
      const country = sp.get("country") || "us";
      const rawLim = sp.get("limit") || "10";
      if (!/^\d+$/.test(rawLim)) {
        return {
          endpoint: "/api/apple/charts",
          response: json({ error: "limit must be a number" }, 400),
        };
      }
      let limit = Number.parseInt(rawLim, 10);
      if (limit !== 10 && limit !== 25 && limit !== 50) {
        limit = limit < 18 ? 10 : limit < 38 ? 25 : 50;
      }
      return {
        endpoint: "/api/apple/charts",
        response: json(await appleCharts(kind, country, limit)),
      };
    }
    if (s1 === "browse" && slug.length === 2) {
      const rawLim = Number.parseInt(sp.get("limit") || "10", 10);
      const limit = Math.max(1, Math.min(Number.isFinite(rawLim) ? rawLim : 10, 25));
      return { endpoint: "/api/apple/browse", response: json(await appleBrowse(limit)) };
    }
    if (s1 === "browse" && s2 === "genre" && s3) {
      const rawLim = Number.parseInt(sp.get("limit") || "10", 10);
      const limit = Math.max(1, Math.min(Number.isFinite(rawLim) ? rawLim : 10, 50));
      const data = await appleGenreCharts(s3, limit);
      return {
        endpoint: "/api/apple/browse/genre/<genre_id>",
        response: data
          ? json(data)
          : json({ error: "Unknown genre id — see /api/apple/browse" }, 404),
      };
    }
    if (s1 === "radio" && slug.length === 2) {
      return { endpoint: "/api/apple/radio", response: json(appleRadioStations()) };
    }
    if (s1 === "radio" && s2 && slug.length === 3) {
      const st = appleRadioStation(s2);
      if (!st) {
        return {
          endpoint: "/api/apple/radio/<station_id>",
          response: json({ error: "Unknown radio station" }, 404),
        };
      }
      st.now_playing = await appleRadioNowPlaying(s2);
      return { endpoint: "/api/apple/radio/<station_id>", response: json(st) };
    }
    if (s1 === "radio" && s2 && s3 === "stream") {
      const url = await appleRadioStreamUrl(s2);
      return {
        endpoint: "/api/apple/radio/<station_id>/stream",
        response: url
          ? redirect(url)
          : json({ error: "Live radio stream unavailable right now" }, 404),
      };
    }
    if (s1 === "track" && rest) {
      const data = await appleGetTrack(rest);
      return {
        endpoint: "/api/apple/track/<track_id>",
        response: data ? json(data) : json({ error: "Track not found" }, 404),
      };
    }
    if (s1 === "album" && rest) {
      return {
        endpoint: "/api/apple/album/<album_id>",
        response: json(await appleGetAlbumTracks(rest)),
      };
    }
    if (s1 === "artist" && rest) {
      const data = await appleGetArtist(rest);
      return {
        endpoint: "/api/apple/artist/<artist_id>",
        response: data ? json(data) : json({ error: "Artist not found" }, 404),
      };
    }
  }

  // SOUNDCLOUD routes: /api/soundcloud/*
  if (s0 === "soundcloud") {
    const rest = slug.slice(2).join("/");
    if (s1 === "search") {
      const q = sp.get("query") || "";
      if (!q) {
        return {
          endpoint: "/api/soundcloud/search",
          response: json({ error: "Query parameter is required" }, 400),
        };
      }
      return {
        endpoint: "/api/soundcloud/search",
        response: json(await scSearchTracks(q, 10)),
      };
    }
    if (s1 === "track" && rest) {
      const data = await scGetTrack(rest);
      return {
        endpoint: "/api/soundcloud/track/<track_id>",
        response: data ? json(data) : json({ error: "Track not found" }, 404),
      };
    }
    if (s1 === "playlist" && rest) {
      return {
        endpoint: "/api/soundcloud/playlist/<playlist_id>",
        response: json(await scGetPlaylistTracks(rest)),
      };
    }
    if (s1 === "artist" && rest) {
      const data = await scGetArtist(rest);
      return {
        endpoint: "/api/soundcloud/artist/<artist_id>",
        response: data ? json(data) : json({ error: "Artist not found" }, 404),
      };
    }
    if (s1 === "stream" && rest) {
      const url = await scGetStreamUrl(rest);
      return {
        endpoint: "/api/soundcloud/stream/<track_id>",
        response: url
          ? redirect(url)
          : json({ error: "SoundCloud stream unavailable" }, 404),
      };
    }
  }

  // LYRICS: GET /api/lyrics
  if (slug.length === 1 && s0 === "lyrics") {
    const artist = sp.get("artist") || "";
    const title = sp.get("title") || "";
    if (!artist || !title) {
      return {
        endpoint: "/api/lyrics",
        response: json({ error: "Artist and title parameters are required" }, 400),
      };
    }
    const durRaw = sp.get("duration");
    const duration = durRaw && /^\d+$/.test(durRaw) ? Number.parseInt(durRaw, 10) : null;
    const hit = await getLyricsWithFallback({
      title,
      artist,
      duration,
      isrc: sp.get("isrc"),
      youtubeId: sp.get("v"),
      spotifyUrl: sp.get("url"),
    });
    return {
      endpoint: "/api/lyrics",
      response: hit ? json(hit) : json({ success: false, error: "Lyrics not found" }, 404),
    };
  }

  // DOWNLOAD: GET /api/download/<track_id>
  if (slug.length >= 2 && s0 === "download") {
    const trackId = slug.slice(1).join("/");
    if (isSpotifyId(trackId)) {
      return {
        endpoint: "/api/download/<track_id>",
        response: json({ error: "Download not available for Spotify tracks" }, 404),
      };
    }
    if (isGaanaId(trackId)) {
      return {
        endpoint: "/api/download/<track_id>",
        response: json(
          { error: "Download not available for Gaana tracks (HLS stream only)" },
          404
        ),
      };
    }
    const trackData = await getSongDetails(trackId);
    if (!trackData) {
      return {
        endpoint: "/api/download/<track_id>",
        response: json({ error: "Track not found" }, 404),
      };
    }
    const requested = sp.get("quality") || "320kbps";
    const qualityMap: Record<string, number> = {
      "320kbps": 320,
      "160kbps": 160,
      "96kbps": 96,
      "48kbps": 48,
      "12kbps": 12,
    };
    const target = qualityMap[requested] ?? 320;
    const br = (q: string) => Number.parseInt(q.replace("kbps", ""), 10) || 0;
    const urls = [...(trackData.downloadUrls || [])].sort(
      (a, b) => br(a.quality) - br(b.quality)
    );
    const chosen = urls.find((u) => u.quality.includes(String(target))) || urls.at(-1);
    if (!chosen?.url) {
      return {
        endpoint: "/api/download/<track_id>",
        response: json({ error: "Download URL not available" }, 404),
      };
    }
    const safeArtist =
      (trackData.artist || "Unknown").replace(/[^\w\s-]/g, "").trim() || "Unknown";
    const safeName =
      (trackData.name || "Unknown").replace(/[^\w\s-]/g, "").trim() || "Unknown";
    const filename = `${safeArtist} - ${safeName}.mp3`;

    const upstream = await fetchWithTimeout(chosen.url, { timeoutMs: 60000 });
    if (!upstream.ok || !upstream.body) {
      return {
        endpoint: "/api/download/<track_id>",
        response: json({ error: "Failed to fetch audio stream" }, 502),
      };
    }
    return {
      endpoint: "/api/download/<track_id>",
      response: new Response(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "private, max-age=300",
        },
      }),
    };
  }

  return {
    endpoint: `/api/${slug.join("/")}`,
    response: json({ error: "Endpoint not found" }, 404),
  };
}

export async function handleMusicApiGet(
  req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
): Promise<Response> {
  const started = Date.now();
  const { slug } = await context.params;
  let endpoint = `/api/${slug.join("/")}`;
  let response: Response;

  try {
    const result = await dispatch(slug, req);
    endpoint = result.endpoint;
    response = result.response;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof UnsupportedKindError) {
      response = json({ error: message }, 501);
    } else if (err instanceof NotFoundError) {
      response = json({ error: message }, 404);
    } else if (err instanceof UpstreamError) {
      response = json({ error: message }, 502);
    } else if (err instanceof InvalidUrlError) {
      response = json({ error: message }, 400);
    } else {
      response = json({ error: message }, 500);
    }
  }

  logApiRequest({
    endpoint,
    method: "GET",
    url: req.nextUrl,
    status: response.status,
    durationMs: Date.now() - started,
    headers: req.headers,
  });

  return withCors(response, req.headers.get("origin"));
}
