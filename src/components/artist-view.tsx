"use client";

import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { AlbumCardTile, Cover, ErrorState, RowSkeleton, SectionHeading, TrackList } from "@/components/ui";
import { accentFromId } from "@/lib/client";
import { useApi } from "@/lib/use-api";
import type { ArtistDetail } from "@/lib/types";

export function ArtistView({ id }: { id: string }) {
  const { playQueue } = usePlayer();
  const { data, loading, error, reload } = useApi<ArtistDetail>(`/api/catalog/artist/${encodeURIComponent(id)}`);

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="shimmer h-80 rounded-3xl" />
        <RowSkeleton count={6} />
      </div>
    );
  }

  if (error || !data) {
    return <ErrorState message={error ?? "This artist could not be loaded."} onRetry={reload} />;
  }

  const { artist, tracks, albums } = data;
  const { color, secondary } = accentFromId(id);

  return (
    <div className="space-y-8">
      <section
        className="fade-up relative overflow-hidden rounded-[30px] border border-white/8 p-5 sm:p-8"
        style={{
          background: `radial-gradient(110% 120% at 0% 0%, ${color}33, transparent 55%), radial-gradient(80% 100% at 100% 0%, ${secondary}22, transparent 50%), rgba(255,255,255,0.02)`,
        }}
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
          <Cover
            src={artist.image}
            alt={artist.name}
            id={id}
            rounded="rounded-full"
            className="h-[170px] w-[170px] shrink-0 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9)] sm:h-[200px] sm:w-[200px]"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
              {artist.verified ? "Verified artist" : "Artist"}
            </p>
            <h1 className="mt-2 truncate text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              {artist.name}
            </h1>
            {artist.followers ? (
              <p className="mt-2 text-xs uppercase tracking-wider text-white/40">{artist.followers} fans</p>
            ) : null}
            {artist.bio ? <p className="mt-3 max-w-2xl line-clamp-3 text-sm leading-relaxed text-white/50">{artist.bio}</p> : null}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => playQueue(tracks)}
                disabled={!tracks.length}
                className="btn-primary disabled:opacity-40"
              >
                <Icon name="play" size={15} /> Play top tracks
              </button>
              <button
                type="button"
                onClick={() => playQueue(tracks, Math.floor(Math.random() * Math.max(tracks.length, 1)))}
                disabled={!tracks.length}
                className="btn-ghost disabled:opacity-40"
              >
                <Icon name="shuffle" size={15} /> Shuffle
              </button>
            </div>
          </div>
        </div>
      </section>

      <section>
        <SectionHeading title="Top tracks" subtitle={`${tracks.length} tracks from this artist`} />
        <TrackList tracks={tracks} emptyLabel="No tracks returned for this artist." />
      </section>

      <section>
        <SectionHeading title="Albums" subtitle="Full records and EPs" />
        {albums.length ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
            {albums.map((album) => (
              <AlbumCardTile key={album.id} album={album} />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-white/10 px-5 py-8 text-center text-sm text-white/40">
            No albums returned for this artist.
          </p>
        )}
      </section>
    </div>
  );
}
