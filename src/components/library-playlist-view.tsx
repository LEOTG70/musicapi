"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { useToast } from "@/components/toast";
import { Cover, ErrorState, RowSkeleton, TrackList } from "@/components/ui";
import { apiSend, formatDate } from "@/lib/client";
import { useApi } from "@/lib/use-api";
import type { Track } from "@/lib/types";

type Detail = {
  playlist: {
    id: number;
    name: string;
    description: string;
    cover: string;
    createdAt: string;
    updatedAt: string;
  };
  tracks: Track[];
};

export function LibraryPlaylistView({ id }: { id: number }) {
  const router = useRouter();
  const { toast } = useToast();
  const { playQueue, openNowPlaying } = usePlayer();
  const detail = useApi<Detail>(`/api/library/playlists/${id}`);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (detail.data) {
      setName(detail.data.playlist.name);
      setDescription(detail.data.playlist.description);
    }
  }, [detail.data]);

  async function save() {
    try {
      await apiSend(`/api/library/playlists/${id}`, "PATCH", { name, description });
      detail.reload();
      setEditing(false);
      toast("Playlist updated", { tone: "success" });
    } catch (error) {
      toast("Could not update the playlist", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  }

  async function remove(track: Track) {
    try {
      await apiSend(`/api/library/playlists/${id}/tracks?trackId=${encodeURIComponent(track.id)}`, "DELETE");
      detail.reload();
      toast("Removed from playlist", { description: track.title });
    } catch (error) {
      toast("Could not remove the track", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  }

  async function removePlaylist() {
    if (!detail.data) return;
    if (!window.confirm(`Delete "${detail.data.playlist.name}"?`)) return;
    try {
      await apiSend(`/api/library/playlists/${id}`, "DELETE");
      toast("Playlist deleted");
      router.push("/library");
    } catch (error) {
      toast("Could not delete the playlist", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  }

  if (detail.loading) {
    return (
      <div className="space-y-5">
        <div className="shimmer h-64 rounded-3xl" />
        <RowSkeleton count={6} />
      </div>
    );
  }

  if (detail.error || !detail.data) {
    return <ErrorState message={detail.error ?? "Playlist not found."} onRetry={detail.reload} />;
  }

  const { playlist, tracks } = detail.data;

  return (
    <div className="space-y-6">
      <section className="hero-glow fade-up relative overflow-hidden rounded-[28px] border border-white/8 bg-gradient-to-br from-white/[0.07] to-transparent p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
          <Cover src={playlist.cover || tracks[0]?.cover || ""} alt={playlist.name} id={String(playlist.id)} className="h-[180px] w-[180px] shrink-0 shadow-2xl" rounded="rounded-2xl" />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-lime">Playlist</p>
            {editing ? (
              <div className="mt-2 space-y-2">
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-2xl font-bold text-white outline-none focus:border-lime/50"
                  aria-label="Playlist name"
                />
                <input
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Description"
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-lime/50"
                  aria-label="Playlist description"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={save} className="btn-primary px-4 py-2 text-xs">
                    Save
                  </button>
                  <button type="button" onClick={() => setEditing(false)} className="btn-ghost px-4 py-2 text-xs">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h1 className="mt-2 truncate text-3xl font-extrabold tracking-tight text-white sm:text-5xl">{playlist.name}</h1>
                <p className="mt-2 max-w-xl text-sm text-white/50">
                  {playlist.description || "A personal MusicAPI playlist."}
                </p>
                <p className="mt-2 text-[11px] uppercase tracking-wider text-white/35">
                  {tracks.length} tracks · Updated {formatDate(playlist.updatedAt)}
                </p>
              </>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => playQueue(tracks)}
                disabled={!tracks.length}
                className="btn-primary disabled:opacity-40"
              >
                <Icon name="play" size={15} /> Play all
              </button>
              <button
                type="button"
                onClick={() => playQueue(tracks, Math.floor(Math.random() * Math.max(tracks.length, 1)))}
                disabled={!tracks.length}
                className="btn-ghost disabled:opacity-40"
              >
                <Icon name="shuffle" size={15} /> Shuffle
              </button>
              <button type="button" onClick={() => setEditing(true)} className="btn-ghost">
                <Icon name="pencil" size={15} /> Edit
              </button>
              <button type="button" onClick={removePlaylist} className="btn-ghost text-red-300 hover:border-red-400/40">
                <Icon name="trash" size={15} /> Delete
              </button>
              {tracks.length ? (
                <button type="button" onClick={openNowPlaying} className="btn-ghost">
                  <Icon name="mic" size={15} /> Now playing
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <section>
        <TrackList tracks={tracks} onRemove={remove} emptyLabel="This playlist is empty. Add tracks from search or Now Playing." />
      </section>
    </div>
  );
}
