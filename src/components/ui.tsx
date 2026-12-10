"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import type { AlbumCard, ArtistCard, PlaylistCard, Track } from "@/lib/types";
import { accentFromId, cn, formatDuration } from "@/lib/client";

export function Cover({
  src,
  alt,
  id,
  className = "",
  rounded = "rounded-2xl",
}: {
  src: string;
  alt: string;
  id: string;
  className?: string;
  rounded?: string;
}) {
  const { color, secondary } = accentFromId(id || alt);
  return (
    <div
      className={cn("cover-shell", rounded, className)}
      style={{ background: `linear-gradient(145deg, ${color}, ${secondary})` }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-black/50">
          <Icon name="disc" size={34} />
        </div>
      )}
    </div>
  );
}

export function SectionHeading({
  title,
  subtitle,
  href,
  action,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  action?: string;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">{title}</h2>
        {subtitle ? <p className="mt-1 text-xs text-white/45 sm:text-sm">{subtitle}</p> : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="group flex items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-white/60 transition hover:border-white/25 hover:text-white"
        >
          {action ?? "See all"}
          <Icon name="chevronRight" size={14} className="transition group-hover:translate-x-0.5" />
        </Link>
      ) : null}
    </div>
  );
}

export function PlayFab({
  onClick,
  active = false,
  size = "md",
  label = "Play",
}: {
  onClick: () => void;
  active?: boolean;
  size?: "sm" | "md" | "lg";
  label?: string;
}) {
  const dimensions = size === "lg" ? "h-14 w-14" : size === "sm" ? "h-9 w-9" : "h-11 w-11";
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex items-center justify-center rounded-full bg-lime text-black shadow-[0_16px_30px_-12px_rgba(208,247,95,0.65)] transition hover:scale-105 active:scale-95",
        dimensions,
      )}
    >
      <Icon name={active ? "pause" : "play"} size={size === "lg" ? 22 : 17} className={active ? "" : "translate-x-[1px]"} />
    </button>
  );
}

export function SongCard({ track, context }: { track: Track; context: Track[] }) {
  const { play, current, isPlaying, toggle, openAddToPlaylist } = usePlayer();
  const active = current?.id === track.id;
  return (
    <div className="group w-[152px] shrink-0 sm:w-[172px]">
      <div className="relative">
        <Cover src={track.cover} alt={track.title} id={track.id} className="aspect-square w-full shadow-lg" />
        <div className="absolute inset-0 flex items-end justify-between rounded-2xl bg-gradient-to-t from-black/70 via-black/0 to-transparent p-3 opacity-0 transition group-hover:opacity-100">
          <PlayFab
            onClick={() => (active ? toggle() : play(track, context))}
            active={active && isPlaying}
            size="sm"
            label={`Play ${track.title}`}
          />
          <button
            type="button"
            aria-label="Add to playlist"
            onClick={() => openAddToPlaylist(track)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white/80 backdrop-blur transition hover:bg-black/80 hover:text-white"
          >
            <Icon name="plus" size={16} />
          </button>
        </div>
        {active ? (
          <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/65 px-2 py-1 backdrop-blur">
            <span className="equalize">
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : null}
      </div>
      <div className="mt-2.5">
        <p className={cn("truncate text-sm font-semibold", active ? "text-lime" : "text-white")}>{track.title}</p>
        <p className="mt-0.5 truncate text-xs text-white/45">{track.artist}</p>
      </div>
    </div>
  );
}

export function AlbumCardTile({ album }: { album: AlbumCard }) {
  return (
    <Link href={`/album/${album.id}`} className="group block">
      <div className="relative">
        <Cover src={album.cover} alt={album.title} id={album.id} className="aspect-square w-full shadow-lg" />
        <div className="absolute inset-0 flex items-end justify-end rounded-2xl bg-gradient-to-t from-black/60 via-transparent to-transparent p-3 opacity-0 transition group-hover:opacity-100">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-lime text-black">
            <Icon name="chevronRight" size={17} />
          </span>
        </div>
      </div>
      <p className="mt-2.5 truncate text-sm font-semibold text-white group-hover:text-lime">{album.title}</p>
      <p className="mt-0.5 truncate text-xs text-white/45">
        {album.year ? `${album.year} · ` : ""}
        {album.artist || "Album"}
      </p>
    </Link>
  );
}

export function PlaylistCardTile({ playlist }: { playlist: PlaylistCard }) {
  return (
    <Link href={`/playlist/${playlist.id}`} className="group flex items-center gap-3 rounded-2xl border border-white/5 bg-white/[0.03] p-2.5 transition hover:border-white/15 hover:bg-white/[0.06]">
      <Cover src={playlist.cover} alt={playlist.title} id={playlist.id} className="h-16 w-16 shrink-0" rounded="rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm font-semibold leading-snug text-white group-hover:text-lime">{playlist.title}</p>
        <p className="mt-1 truncate text-xs text-white/45">
          {playlist.songCount ? `${playlist.songCount} songs` : "Playlist"}
          {playlist.owner ? ` · ${playlist.owner}` : ""}
        </p>
      </div>
      <span className="pr-1 text-white/30 transition group-hover:text-lime">
        <Icon name="chevronRight" size={16} />
      </span>
    </Link>
  );
}

export function ArtistBubble({ artist }: { artist: ArtistCard }) {
  return (
    <Link href={`/artist/${artist.id}`} className="group flex w-[116px] shrink-0 flex-col items-center sm:w-[132px]">
      <Cover
        src={artist.image}
        alt={artist.name}
        id={artist.id}
        rounded="rounded-full"
        className="h-[104px] w-[104px] shadow-lg transition group-hover:scale-[1.03] sm:h-[120px] sm:w-[120px]"
      />
      <p className="mt-2.5 line-clamp-2 text-center text-sm font-semibold text-white group-hover:text-lime">{artist.name}</p>
      <p className="mt-0.5 text-[11px] uppercase tracking-wider text-white/35">{artist.role}</p>
    </Link>
  );
}

export function TrackList({
  tracks,
  emptyLabel = "Nothing here yet.",
  showAlbum = true,
  onRemove,
}: {
  tracks: Track[];
  emptyLabel?: string;
  showAlbum?: boolean;
  onRemove?: (track: Track) => void;
}) {
  const { play, current, isPlaying, toggle, isFavorite, toggleFavorite, openAddToPlaylist, openNowPlaying } = usePlayer();

  if (!tracks.length) {
    return (
      <div className="rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center">
        <p className="text-sm text-white/50">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="hidden px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-white/30 md:grid md:grid-cols-[30px_46px_minmax(0,1.6fr)_minmax(0,1fr)_62px_auto] md:items-center md:gap-4">
        <span>#</span>
        <span />
        <span>Title</span>
        <span>Album</span>
        <span className="flex justify-end">
          <Icon name="clock" size={14} />
        </span>
        <span className="w-[132px] text-right">Actions</span>
      </div>
      {tracks.map((track, position) => {
        const active = current?.id === track.id;
        return (
          <div key={`${track.id}-${position}`} className="song-row group" data-active={active}>
            <button
              type="button"
              onClick={() => (active ? toggle() : play(track, tracks))}
              className="flex h-7 w-7 items-center justify-center text-xs font-semibold text-white/35 transition hover:text-white"
              aria-label={`Play ${track.title}`}
            >
              {active && isPlaying ? (
                <span className="equalize">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <>
                  <span className="group-hover:hidden">{String(position + 1).padStart(2, "0")}</span>
                  <Icon name="play" size={13} className="hidden group-hover:block" />
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => (active ? openNowPlaying() : play(track, tracks))}
              className="block text-left"
              aria-label={`Open ${track.title}`}
            >
              <Cover src={track.cover} alt={track.title} id={track.id} className="h-11 w-11" rounded="rounded-lg" />
            </button>
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => (active ? openNowPlaying() : play(track, tracks))}
                className={cn("block max-w-full truncate text-left text-sm font-semibold hover:underline", active ? "text-lime" : "text-white")}
              >
                {track.title}
              </button>
              <p className="mt-0.5 truncate text-xs text-white/45">{track.artist || "Unknown artist"}</p>
            </div>
            <p className={cn("hidden truncate text-xs text-white/40 md:block", !showAlbum && "md:hidden")}>{track.album}</p>
            <p className="hidden text-right text-xs tabular-nums text-white/40 md:block">{formatDuration(track.duration)}</p>
            <div className="flex items-center justify-end gap-0.5">
              <button
                type="button"
                aria-label={isFavorite(track.id) ? "Remove from Liked Songs" : "Add to Liked Songs"}
                onClick={() => toggleFavorite(track)}
                className="icon-btn h-8 w-8"
                data-active={isFavorite(track.id)}
              >
                <Icon name="heart" size={15} filled={isFavorite(track.id)} />
              </button>
              <button
                type="button"
                aria-label="Add to playlist"
                onClick={() => openAddToPlaylist(track)}
                className="icon-btn hidden h-8 w-8 sm:flex"
              >
                <Icon name="plus" size={16} />
              </button>
              {onRemove ? (
                <button
                  type="button"
                  aria-label="Remove track"
                  onClick={() => onRemove(track)}
                  className="icon-btn h-8 w-8 hover:text-red-300"
                >
                  <Icon name="trash" size={15} />
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function RowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 px-3 py-2">
          <div className="shimmer h-11 w-11 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="shimmer h-3.5 w-1/3 rounded-full" />
            <div className="shimmer h-3 w-1/5 rounded-full" />
          </div>
          <div className="shimmer h-3 w-10 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-2">
          <div className="shimmer aspect-square w-full rounded-2xl" />
          <div className="shimmer h-3.5 w-2/3 rounded-full" />
          <div className="shimmer h-3 w-1/2 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl border border-red-400/20 bg-red-500/[0.06] px-6 py-10 text-center">
      <p className="text-sm font-semibold text-red-200">{message}</p>
      <p className="mt-1 text-xs text-white/45">
        MusicAPI depends on a live music catalog. Check the connection and try again.
      </p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn-ghost mt-4">
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.05] text-white/40">
        <Icon name="headphones" size={26} />
      </span>
      <p className="mt-4 text-base font-semibold text-white">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-white/45">{description}</p>
    </div>
  );
}
