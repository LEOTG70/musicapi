"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import {
  AlbumCardTile,
  ArtistBubble,
  CardSkeleton,
  Cover,
  EmptyState,
  ErrorState,
  PlaylistCardTile,
  RowSkeleton,
  SectionHeading,
  TrackList,
} from "@/components/ui";
import { apiUrl, cn } from "@/lib/client";
import type { SearchBundle } from "@/lib/types";

type Scope = "all" | "songs" | "albums" | "artists" | "playlists";

const SCOPES: { value: Scope; label: string; key: keyof SearchBundle["counts"] | null }[] = [
  { value: "all", label: "All", key: null },
  { value: "songs", label: "Songs", key: "songs" },
  { value: "albums", label: "Albums", key: "albums" },
  { value: "artists", label: "Artists", key: "artists" },
  { value: "playlists", label: "Playlists", key: "playlists" },
];

const SUGGESTIONS = [
  "Arijit Singh",
  "Lofi chill",
  "Punjabi hits",
  "Dua Lipa",
  "K-pop",
  "Bollywood 2026",
  "Jazz",
  "Taylor Swift",
];

export function SearchView({ initialQuery }: { initialQuery: string }) {
  const { play, playQueue, current, isPlaying, toggle } = usePlayer();
  const [input, setInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<Scope>("all");
  const [bundle, setBundle] = useState<SearchBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    setInput(initialQuery);
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setQuery(input.trim());
    }, 420);
    return () => window.clearTimeout(handle);
  }, [input]);

  useEffect(() => {
    if (!query) {
      setBundle(null);
      setError(null);
      setLoading(false);
      return;
    }
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    fetch(apiUrl(`/api/catalog/search?q=${encodeURIComponent(query)}`), { signal: controller.signal })
      .then(async (res) => {
        const text = await res.text();
        const payload = text ? (JSON.parse(text) as unknown) : null;
        if (!res.ok) {
          const message =
            payload && typeof payload === "object" && "error" in payload
              ? String((payload as { error: unknown }).error)
              : `Search failed (${res.status})`;
          throw new Error(message);
        }
        return payload as SearchBundle;
      })
      .then((data) => {
        if (requestRef.current !== requestId) return;
        setBundle(data);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        if (requestRef.current !== requestId) return;
        setError(caught instanceof Error ? caught.message : "Search failed.");
        setBundle(null);
        setLoading(false);
      });
    return () => controller.abort();
  }, [query]);

  useEffect(() => {
    const url = query ? `/search?q=${encodeURIComponent(query)}` : "/search";
    window.history.replaceState(null, "", url);
  }, [query]);

  const songs = bundle?.songs ?? [];
  const albums = bundle?.albums ?? [];
  const artists = bundle?.artists ?? [];
  const playlists = bundle?.playlists ?? [];
  const topResult = songs[0];

  function runSearch(value: string) {
    const next = value.trim();
    setInput(next);
    setQuery(next);
  }

  return (
    <div className="space-y-8">
      <section className="fade-up">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lime">Search</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Find your next favourite.</h1>
        <p className="mt-2 max-w-2xl text-sm text-white/45">
          One bar, every scope. Songs, albums, artists and playlists from the JioSaavn catalog — press ⌘K / Ctrl+K
          anywhere to jump back here.
        </p>

        <div className="mt-6">
          <div className="glass flex items-center gap-3 rounded-full px-4 py-3 shadow-[0_24px_60px_-40px_rgba(0,0,0,1)] focus-within:border-lime/40">
            <Icon name="search" size={19} className="shrink-0 text-white/40" />
            <input
              ref={inputRef}
              data-search-input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") runSearch(input);
                if (event.key === "Escape") setInput("");
              }}
              placeholder="Songs, artists, albums, playlists…"
              className="min-w-0 flex-1 bg-transparent text-sm font-medium text-white outline-none placeholder:text-white/30 sm:text-base"
              aria-label="Search the music catalog"
            />
            {input ? (
              <button
                type="button"
                onClick={() => {
                  setInput("");
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="icon-btn h-8 w-8 shrink-0"
                aria-label="Clear search"
              >
                <Icon name="close" size={16} />
              </button>
            ) : null}
            <button type="button" onClick={() => runSearch(input)} className="btn-primary shrink-0 px-4 py-2 text-xs sm:text-sm">
              Search
            </button>
          </div>

          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
            {SCOPES.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setScope(item.value)}
                className="pill-tab shrink-0"
                data-active={scope === item.value}
              >
                {item.label}
                {item.key && bundle ? (
                  <span className={cn("ml-1.5 text-[10px]", scope === item.value ? "text-black/60" : "text-white/30")}>
                    {bundle.counts[item.key]}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      </section>

      {!query ? (
        <section className="space-y-6">
          <div className="rounded-3xl border border-white/8 bg-white/[0.02] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white/80">
              <Icon name="sparkle" size={16} className="text-lime" /> Try a starting point
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => runSearch(suggestion)}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-white/60 transition hover:border-lime/40 hover:text-lime"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
          <EmptyState
            title="Search the whole catalog"
            description="Type a song, an artist, an album or a playlist. Scopes filter instantly and every result can be played, liked, or added to a playlist."
          />
        </section>
      ) : null}

      {query && loading ? (
        <div className="space-y-6">
          <div className="shimmer h-28 rounded-3xl" />
          <RowSkeleton count={6} />
          <CardSkeleton count={5} />
        </div>
      ) : null}

      {query && error && !loading ? <ErrorState message={error} onRetry={() => runSearch(query)} /> : null}

      {query && !loading && !error && bundle ? (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-white/45">
              Results for <span className="font-semibold text-white">&ldquo;{bundle.query}&rdquo;</span> ·{" "}
              {bundle.counts.songs + bundle.counts.albums + bundle.counts.artists + bundle.counts.playlists} matches
            </p>
            {songs.length ? (
              <div className="flex gap-2">
                <button type="button" onClick={() => playQueue(songs)} className="btn-primary px-4 py-2 text-xs">
                  <Icon name="play" size={14} /> Play all
                </button>
                <button
                  type="button"
                  onClick={() => playQueue(songs, Math.floor(Math.random() * songs.length))}
                  className="btn-ghost px-4 py-2 text-xs"
                >
                  <Icon name="shuffle" size={14} /> Shuffle
                </button>
              </div>
            ) : null}
          </div>

          {(scope === "all" || scope === "songs") && topResult ? (
            <section className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/35">Top result</p>
                <div className="group relative overflow-hidden rounded-3xl border border-white/8 bg-white/[0.03] p-4">
                  <Cover src={topResult.cover} alt={topResult.title} id={topResult.id} className="aspect-square w-full" />
                  <p className="mt-3 truncate text-lg font-bold text-white">{topResult.title}</p>
                  <p className="mt-1 truncate text-xs text-white/45">
                    {topResult.artist} · {topResult.album}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (current?.id === topResult.id ? toggle() : play(topResult, songs))}
                      className="btn-primary px-4 py-2 text-xs"
                    >
                      <Icon name={current?.id === topResult.id && isPlaying ? "pause" : "play"} size={14} />
                      {current?.id === topResult.id && isPlaying ? "Pause" : "Play"}
                    </button>
                    <Link href={topResult.albumId ? `/album/${topResult.albumId}` : `/search?q=${encodeURIComponent(topResult.album)}`} className="btn-ghost px-3 py-2 text-xs">
                      Album
                    </Link>
                  </div>
                </div>
              </div>
              <div className="min-w-0">
                <SectionHeading title="Songs" subtitle={`${songs.length} songs in this result`} />
                <TrackList tracks={scope === "songs" ? songs : songs.slice(0, 8)} showAlbum />
              </div>
            </section>
          ) : null}

          {scope === "songs" && !topResult ? <EmptyState title="No songs found" description="Try another spelling or a broader query." /> : null}

          {(scope === "all" || scope === "albums") && albums.length ? (
            <section>
              <SectionHeading title="Albums" subtitle="Full records with every track." />
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {albums.map((album) => (
                  <AlbumCardTile key={album.id} album={album} />
                ))}
              </div>
            </section>
          ) : null}

          {(scope === "all" || scope === "artists") && artists.length ? (
            <section>
              <SectionHeading title="Artists" subtitle="Open a profile for top tracks and albums." />
              <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
                {artists.map((artist) => (
                  <ArtistBubble key={artist.id} artist={artist} />
                ))}
              </div>
            </section>
          ) : null}

          {(scope === "all" || scope === "playlists") && playlists.length ? (
            <section>
              <SectionHeading title="Playlists" subtitle="Editorial and user playlists from the catalog." />
              <div className="grid gap-1.5 sm:grid-cols-2">
                {playlists.map((playlist) => (
                  <PlaylistCardTile key={playlist.id} playlist={playlist} />
                ))}
              </div>
            </section>
          ) : null}

          {((scope === "albums" && !albums.length) ||
            (scope === "artists" && !artists.length) ||
            (scope === "playlists" && !playlists.length)) && (
            <EmptyState
              title={`No ${scope} found`}
              description="This scope came back empty. Switch back to All or try a different phrase."
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
