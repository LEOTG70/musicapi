"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { useToast } from "@/components/toast";
import { apiGet, apiSend } from "@/lib/client";
import type { LocalPlaylist } from "@/lib/types";
import { Cover } from "@/components/ui";

export function AddToPlaylistDialog() {
  const { addToPlaylistTrack, closeAddToPlaylist } = usePlayer();
  const { toast } = useToast();
  const [playlists, setPlaylists] = useState<LocalPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiGet<{ playlists: LocalPlaylist[] }>("/api/library/playlists")
      .then((data) => {
        if (active) setPlaylists(data.playlists);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!addToPlaylistTrack) return null;
  const track = addToPlaylistTrack;

  async function addTo(playlist: LocalPlaylist) {
    setBusyId(playlist.id);
    try {
      const result = await apiSend<{ duplicate: boolean }>(`/api/library/playlists/${playlist.id}/tracks`, "POST", track);
      toast(result.duplicate ? "Already in that playlist" : `Added to ${playlist.name}`, {
        description: track.title,
        tone: result.duplicate ? "info" : "success",
      });
      if (!result.duplicate) {
        setPlaylists((current) =>
          current.map((item) => (item.id === playlist.id ? { ...item, trackCount: item.trackCount + 1 } : item)),
        );
      }
      closeAddToPlaylist();
    } catch (error) {
      toast("Could not add the track", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function createAndAdd() {
    if (!name.trim()) return;
    try {
      const created = await apiSend<{ playlist: { id: number; name: string } }>("/api/library/playlists", "POST", {
        name,
      });
      await apiSend(`/api/library/playlists/${created.playlist.id}/tracks`, "POST", track);
      toast(`Added to ${created.playlist.name}`, { description: track.title, tone: "success" });
      closeAddToPlaylist();
    } catch (error) {
      toast("Could not create the playlist", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center">
      <button type="button" aria-label="Close" className="scrim absolute inset-0" onClick={closeAddToPlaylist} />
      <div className="fade-up relative w-full max-w-md rounded-3xl border border-white/10 bg-[#101318] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Cover src={track.cover} alt={track.title} id={track.id} className="h-12 w-12" rounded="rounded-lg" />
            <div>
              <p className="text-sm font-semibold text-white">Add to playlist</p>
              <p className="mt-0.5 line-clamp-1 text-xs text-white/45">{track.title}</p>
            </div>
          </div>
          <button type="button" onClick={closeAddToPlaylist} className="icon-btn" aria-label="Close dialog">
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="mt-4 max-h-[42vh] space-y-1.5 overflow-y-auto pr-1">
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((index) => (
                <div key={index} className="shimmer h-14 rounded-xl" />
              ))}
            </div>
          ) : playlists.length ? (
            playlists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                disabled={busyId === playlist.id}
                onClick={() => addTo(playlist)}
                className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-left transition hover:border-lime/40 hover:bg-white/[0.07] disabled:opacity-50"
              >
                <Cover src={playlist.cover} alt={playlist.name} id={String(playlist.id)} className="h-10 w-10" rounded="rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-white">{playlist.name}</span>
                  <span className="block text-xs text-white/40">{playlist.trackCount} tracks</span>
                </span>
                <Icon name="plus" size={16} className="text-lime" />
              </button>
            ))
          ) : (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/45">
              No playlists yet. Create your first one below.
            </p>
          )}
        </div>

        {creating ? (
          <div className="mt-4 flex gap-2">
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void createAndAdd();
              }}
              placeholder="Playlist name"
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-sm text-white outline-none placeholder:text-white/30 focus:border-lime/50"
            />
            <button type="button" onClick={createAndAdd} className="btn-primary px-4 py-2 text-sm">
              Create
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-2.5 text-sm font-semibold text-white transition hover:border-lime/40 hover:text-lime"
          >
            <Icon name="plus" size={16} /> New playlist
          </button>
        )}
      </div>
    </div>
  );
}
