"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import {
  AlbumCardTile,
  ArtistBubble,
  CardSkeleton,
  Cover,
  ErrorState,
  PlaylistCardTile,
  RowSkeleton,
  SectionHeading,
  SongCard,
} from "@/components/ui";
import { useApi } from "@/lib/use-api";
import { greeting } from "@/lib/client";
import type { DiscoverData, LocalPlaylist, Track } from "@/lib/types";

const MOODS = [
  { label: "All", query: "" },
  { label: "Energize", query: "party dance hits" },
  { label: "Relax", query: "acoustic chill" },
  { label: "Workout", query: "workout gym music" },
  { label: "Commute", query: "road trip songs" },
  { label: "Focus", query: "instrumental study" },
  { label: "Romance", query: "romantic love songs" },
];

type HistoryTrack = Track & { playedAt: string };

export default function HomePage() {
  const { play, playQueue, current, isPlaying, toggle } = usePlayer();
  const [hello, setHello] = useState("Good evening");
  const discover = useApi<DiscoverData>("/api/catalog/discover");
  const recent = useApi<{ tracks: HistoryTrack[] }>("/api/library/history?limit=10");
  const localPlaylists = useApi<{ playlists: LocalPlaylist[] }>("/api/library/playlists");

  useEffect(() => {
    setHello(greeting());
  }, []);

  const trending = discover.data?.trending ?? [];
  const history = recent.data?.tracks ?? [];
  const playlists = localPlaylists.data?.playlists ?? [];
  const heroTrack = trending[0];

  return (
    <div className="space-y-10">
      <section className="hero-glow fade-up rounded-[28px] border border-white/8 bg-gradient-to-br from-white/[0.06] via-white/[0.02] to-transparent p-5 sm:p-7 lg:p-9">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-lime">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-lime" />
              {hello}
            </div>
            <h1 className="mt-3 text-[34px] font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-[56px]">
              Your music,
              <br className="hidden sm:block" /> reimagined.
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/50 sm:text-base">
              Search JioSaavn&apos;s full catalog, stream up to 320kbps, follow synced lyrics, and keep a library that
              actually remembers what you love.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => (heroTrack ? play(heroTrack, trending) : undefined)}
                disabled={!heroTrack}
                className="btn-primary disabled:opacity-50"
              >
                <Icon name="play" size={16} /> Play trending
              </button>
              <button
                type="button"
                onClick={() => playQueue(trending, Math.floor(Math.random() * Math.max(trending.length, 1)))}
                disabled={!trending.length}
                className="btn-ghost disabled:opacity-40"
              >
                <Icon name="shuffle" size={16} /> Surprise me
              </button>
              <Link href="/search" className="btn-ghost">
                <Icon name="search" size={16} /> Search catalog
              </Link>
            </div>
          </div>

          <div className="hidden w-[260px] shrink-0 flex-col gap-3 rounded-3xl border border-white/8 bg-black/25 p-4 lg:flex">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Now in the room</p>
            {heroTrack ? (
              <>
                <button type="button" onClick={() => (current?.id === heroTrack.id ? toggle() : play(heroTrack, trending))} className="group relative">
                  <Cover
                    src={heroTrack.cover}
                    alt={heroTrack.title}
                    id={heroTrack.id}
                    rounded="rounded-2xl"
                    className="aspect-square w-full"
                  />
                  <span className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-lime text-black transition group-hover:scale-105">
                    <Icon name={current?.id === heroTrack.id && isPlaying ? "pause" : "play"} size={17} />
                  </span>
                </button>
                <div>
                  <p className="truncate text-sm font-semibold text-white">{heroTrack.title}</p>
                  <p className="mt-0.5 truncate text-xs text-white/45">{heroTrack.artist}</p>
                </div>
              </>
            ) : (
              <div className="shimmer aspect-square w-full rounded-2xl" />
            )}
            <div className="mt-1 grid grid-cols-3 gap-2 border-t border-white/8 pt-3 text-center">
              <div>
                <p className="text-sm font-bold text-white">{trending.length}</p>
                <p className="text-[9px] uppercase tracking-wider text-white/35">Trending</p>
              </div>
              <div>
                <p className="text-sm font-bold text-white">{playlists.length}</p>
                <p className="text-[9px] uppercase tracking-wider text-white/35">Playlists</p>
              </div>
              <div>
                <p className="text-sm font-bold text-white">{history.length}</p>
                <p className="text-[9px] uppercase tracking-wider text-white/35">Recent</p>
              </div>
            </div>
          </div>
        </div>

        <div className="no-scrollbar mt-6 flex gap-2 overflow-x-auto pb-1">
          {MOODS.map((mood) =>
            mood.query ? (
              <Link
                key={mood.label}
                href={`/search?q=${encodeURIComponent(mood.query)}`}
                className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-white/60 transition hover:border-lime/40 hover:text-lime"
              >
                {mood.label}
              </Link>
            ) : (
              <span
                key={mood.label}
                className="shrink-0 rounded-full bg-lime px-3.5 py-1.5 text-xs font-bold text-black"
              >
                {mood.label}
              </span>
            ),
          )}
        </div>
      </section>

      {discover.error ? <ErrorState message={discover.error} onRetry={discover.reload} /> : null}

      {history.length > 0 ? (
        <section className="fade-up">
          <SectionHeading
            title="Jump back in"
            subtitle="Picks up exactly where the last session ended."
            href="/library?tab=history"
          />
          <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2">
            {history.slice(0, 8).map((track) => (
              <SongCard key={`${track.id}-${track.playedAt}`} track={track} context={history} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="fade-up">
        <SectionHeading
          title="Trending right now"
          subtitle="Live from the JioSaavn charts, refreshed continuously."
          href="/search?q=trending%20hits"
        />
        {discover.loading ? (
          <div className="no-scrollbar flex gap-4 overflow-x-auto">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="w-[152px] shrink-0 sm:w-[172px]">
                <div className="shimmer aspect-square w-full rounded-2xl" />
                <div className="shimmer mt-2.5 h-3.5 w-3/4 rounded-full" />
                <div className="shimmer mt-2 h-3 w-1/2 rounded-full" />
              </div>
            ))}
          </div>
        ) : (
          <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2">
            {trending.map((track) => (
              <SongCard key={track.id} track={track} context={trending} />
            ))}
          </div>
        )}
      </section>

      {playlists.length > 0 ? (
        <section className="fade-up">
          <SectionHeading title="Your library" subtitle="Playlists saved in the MusicAPI database." href="/library" action="Open library" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {playlists.slice(0, 3).map((playlist) => (
              <Link
                key={playlist.id}
                href={`/library/${playlist.id}`}
                className="group flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-3 transition hover:border-lime/30 hover:bg-white/[0.06]"
              >
                <Cover src={playlist.cover} alt={playlist.name} id={String(playlist.id)} className="h-16 w-16" rounded="rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white group-hover:text-lime">{playlist.name}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-white/40">{playlist.description || "Personal playlist"}</p>
                  <p className="mt-1 text-[10px] uppercase tracking-wider text-white/30">{playlist.trackCount} tracks</p>
                </div>
                <Icon name="chevronRight" size={16} className="text-white/30 group-hover:text-lime" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="fade-up">
        <SectionHeading
          title="New releases"
          subtitle="Fresh albums and singles from the catalog."
          href="/search?q=new%20releases"
        />
        {discover.loading ? (
          <CardSkeleton count={5} />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {(discover.data?.newReleases ?? []).slice(0, 12).map((track) => (
              <AlbumCardTile
                key={track.id}
                album={{
                  id: track.albumId || track.id,
                  title: track.title,
                  cover: track.cover,
                  artist: track.artist,
                  year: track.year,
                  songCount: 0,
                  language: track.language,
                }}
              />
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="fade-up">
          <SectionHeading title="Featured playlists" subtitle="Editorial picks ready to stream." href="/search?q=romantic" />
          {discover.loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="shimmer h-[86px] rounded-2xl" />
              ))}
            </div>
          ) : (
            <div className="grid gap-2.5">
              {(discover.data?.playlists ?? []).slice(0, 6).map((playlist) => (
                <PlaylistCardTile key={playlist.id} playlist={playlist} />
              ))}
            </div>
          )}
        </section>

        <section className="fade-up">
          <SectionHeading title="Top artists" subtitle="The voices behind the trending shelf." href="/search?q=top%20artists" />
          {discover.loading ? (
            <RowSkeleton count={4} />
          ) : (
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
              {(discover.data?.artists ?? []).map((artist) => (
                <ArtistBubble key={artist.id} artist={artist} />
              ))}
            </div>
          )}
          <div className="mt-5">
            <SectionHeading title="Charts" subtitle="Live chart playlists by region." />
            <div className="grid gap-2.5">
              {(discover.data?.charts ?? []).slice(0, 3).map((playlist) => (
                <PlaylistCardTile key={playlist.id} playlist={playlist} />
              ))}
            </div>
          </div>
        </section>
      </div>

      <footer className="rounded-3xl border border-white/8 bg-white/[0.02] p-5 text-xs leading-relaxed text-white/35">
        <div className="flex flex-wrap items-center gap-2 text-white/60">
          <Icon name="sparkle" size={15} className="text-lime" />
          <span className="font-semibold text-white/80">MusicAPI</span>
          <span>· Next.js port of raihan-rifat07/MusicAPI v3.6.0</span>
        </div>
        <p className="mt-2">
          Music metadata and streams come from JioSaavn via the public Sumit Kolhe API. Lyrics come from LRCLib. This is
          an independent, unofficial project and is not affiliated with JioSaavn. Personal library data (playlists,
          liked songs, history, comments) lives in this deployment&apos;s PostgreSQL database.
        </p>
      </footer>
    </div>
  );
}
