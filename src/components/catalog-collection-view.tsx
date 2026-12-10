"use client";

import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { Cover, ErrorState, RowSkeleton, TrackList } from "@/components/ui";
import { useApi } from "@/lib/use-api";
import { accentFromId } from "@/lib/client";
import type { AlbumCard, PlaylistCard, Track } from "@/lib/types";

type CollectionResponse = {
  album?: AlbumCard;
  playlist?: PlaylistCard;
  tracks: Track[];
};

export function CatalogCollectionView({ id, kind }: { id: string; kind: "album" | "playlist" }) {
  const { playQueue } = usePlayer();
  const endpoint = kind === "album" ? `/api/catalog/album/${encodeURIComponent(id)}` : `/api/catalog/playlist/${encodeURIComponent(id)}`;
  const { data, loading, error, reload } = useApi<CollectionResponse>(endpoint);

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="shimmer h-72 rounded-3xl" />
        <RowSkeleton count={8} />
      </div>
    );
  }

  if (error || !data) {
    return <ErrorState message={error ?? "This collection could not be loaded."} onRetry={reload} />;
  }

  const meta = data.album ?? data.playlist;
  if (!meta) return <ErrorState message="This collection could not be loaded." onRetry={reload} />;

  const title = data.album ? data.album.title : (data.playlist?.title ?? "Collection");
  const artist = data.album ? data.album.artist : (data.playlist?.owner ?? "");
  const description = data.playlist?.description ?? "";
  const songCount = data.tracks.length || data.album?.songCount || data.playlist?.songCount || 0;
  const year = data.album?.year ?? "";
  const language = data.album?.language ?? "";
  const { color, secondary } = accentFromId(id);
  const totalSeconds = data.tracks.reduce((sum, track) => sum + track.duration, 0);
  const minutes = Math.round(totalSeconds / 60);

  return (
    <div className="space-y-6">
      <section
        className="fade-up relative overflow-hidden rounded-[30px] border border-white/8 p-5 sm:p-8"
        style={{
          background: `radial-gradient(120% 120% at 0% 0%, ${color}33, transparent 55%), radial-gradient(90% 90% at 100% 0%, ${secondary}22, transparent 50%), rgba(255,255,255,0.02)`,
        }}
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
          <Cover
            src={meta.cover}
            alt={title}
            id={id}
            className="h-[186px] w-[186px] shrink-0 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9)]"
            rounded="rounded-3xl"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-lime">
              {kind === "album" ? "Album" : "Playlist"}
            </p>
            <h1 className="mt-2 line-clamp-2 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
              {title}
            </h1>
            {description ? <p className="mt-2 line-clamp-2 max-w-xl text-sm text-white/50">{description}</p> : null}
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/45">
              {artist ? <span className="font-semibold text-white/70">{artist}</span> : null}
              {year ? <span>· {year}</span> : null}
              {language ? <span className="capitalize">· {language}</span> : null}
              <span>· {songCount} songs</span>
              {minutes ? <span>· {minutes} min</span> : null}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => playQueue(data.tracks)}
                disabled={!data.tracks.length}
                className="btn-primary disabled:opacity-40"
              >
                <Icon name="play" size={15} /> Play
              </button>
              <button
                type="button"
                onClick={() => playQueue(data.tracks, Math.floor(Math.random() * Math.max(data.tracks.length, 1)))}
                disabled={!data.tracks.length}
                className="btn-ghost disabled:opacity-40"
              >
                <Icon name="shuffle" size={15} /> Shuffle
              </button>
              <button
                type="button"
                onClick={() => playQueue(data.tracks, 0)}
                disabled={!data.tracks.length}
                className="btn-ghost disabled:opacity-40"
              >
                <Icon name="queue" size={15} /> Start queue
              </button>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-white/35">
          <Icon name="disc" size={14} /> Track listing
        </div>
        <TrackList tracks={data.tracks} emptyLabel="This collection has no playable tracks right now." />
      </section>

      <p className="px-1 text-[11px] leading-relaxed text-white/30">
        Metadata and 320kbps streams are served by the public JioSaavn catalog API. Availability can change upstream
        without notice.
      </p>
    </div>
  );
}
