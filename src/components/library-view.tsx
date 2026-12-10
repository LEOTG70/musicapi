"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { useToast } from "@/components/toast";
import { Cover, EmptyState, ErrorState, RowSkeleton, TrackList } from "@/components/ui";
import { apiSend, cn, formatLongDuration } from "@/lib/client";
import { useApi } from "@/lib/use-api";
import type { LocalPlaylist, Track } from "@/lib/types";

type Tab = "playlists" | "liked" | "history" | "stats";

type Stats = {
  plays: number;
  seconds: number;
  uniqueTracks: number;
  topTracks: { trackId: string; title: string; artist: string; cover: string; plays: number }[];
  topArtists: { artist: string; plays: number; cover: string }[];
};

const TABS: { value: Tab; label: string; icon: "library" | "heart" | "clock" | "trending" }[] = [
  { value: "playlists", label: "Playlists", icon: "library" },
  { value: "liked", label: "Liked songs", icon: "heart" },
  { value: "history", label: "Recently played", icon: "clock" },
  { value: "stats", label: "Listening stats", icon: "trending" },
];

export function LibraryView({ initialTab }: { initialTab: string }) {
  const { toast } = useToast();
  const { favoritesVersion, playQueue } = usePlayer();
  const [tab, setTab] = useState<Tab>(
    TABS.some((item) => item.value === initialTab) ? (initialTab as Tab) : "playlists",
  );
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const playlists = useApi<{ playlists: LocalPlaylist[] }>("/api/library/playlists");
  const favorites = useApi<{ tracks: Track[] }>(`/api/library/favorites?v=${favoritesVersion}`);
  const history = useApi<{ tracks: (Track & { playedAt: string })[] }>("/api/library/history?limit=100");
  const stats = useApi<Stats>("/api/library/stats");

  useEffect(() => {
    setTab(TABS.some((item) => item.value === initialTab) ? (initialTab as Tab) : "playlists");
  }, [initialTab]);

  useEffect(() => {
    window.history.replaceState(null, "", `/library?tab=${tab}`);
  }, [tab]);

  useEffect(() => {
    if (tab === "history") history.reload();
    if (tab === "stats") stats.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function createPlaylist() {
    if (!name.trim()) return;
    setCreating(true);
    try {
      await apiSend("/api/library/playlists", "POST", { name, description });
      setName("");
      setDescription("");
      setShowCreate(false);
      playlists.reload();
      toast("Playlist created", { description: name, tone: "success" });
    } catch (error) {
      toast("Could not create the playlist", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    } finally {
      setCreating(false);
    }
  }

  async function deletePlaylist(playlist: LocalPlaylist) {
    if (!window.confirm(`Delete "${playlist.name}"? This removes its tracks from the library.`)) return;
    try {
      await apiSend(`/api/library/playlists/${playlist.id}`, "DELETE");
      playlists.reload();
      toast("Playlist deleted", { description: playlist.name });
    } catch (error) {
      toast("Could not delete the playlist", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  }

  async function clearHistory() {
    if (!window.confirm("Clear all listening history?")) return;
    try {
      await apiSend("/api/library/history", "DELETE");
      history.reload();
      toast("History cleared");
    } catch (error) {
      toast("Could not clear history", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  }

  const favoriteTracks = favorites.data?.tracks ?? [];
  const historyTracks = history.data?.tracks ?? [];
  const playlistRows = playlists.data?.playlists ?? [];

  return (
    <div className="space-y-7">
      <section className="hero-glow fade-up rounded-[28px] border border-white/8 bg-gradient-to-br from-white/[0.06] via-white/[0.02] to-transparent p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lime">Library</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Everything you keep.</h1>
            <p className="mt-2 max-w-xl text-sm text-white/45">
              Playlists, liked songs and listening history are stored in PostgreSQL — reload the page and it all comes
              back.
            </p>
          </div>
          <button type="button" onClick={() => setShowCreate((value) => !value)} className="btn-primary">
            <Icon name="plus" size={16} /> New playlist
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { label: "Playlists", value: playlistRows.length },
            { label: "Liked songs", value: favoriteTracks.length },
            { label: "Plays logged", value: stats.data?.plays ?? 0 },
            { label: "Hours listened", value: stats.data ? Math.round(stats.data.seconds / 3600) : 0 },
          ].map((item) => (
            <div key={item.label} className="rounded-2xl border border-white/8 bg-black/20 px-4 py-3">
              <p className="text-xl font-bold text-white">{item.value}</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-wider text-white/35">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      {showCreate ? (
        <section className="fade-up rounded-3xl border border-lime/25 bg-lime/[0.04] p-5">
          <p className="text-sm font-semibold text-white">Create a playlist</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Playlist name"
              className="rounded-full border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-lime/50"
            />
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional description"
              className="rounded-full border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-lime/50"
            />
            <button type="button" onClick={createPlaylist} disabled={creating || !name.trim()} className="btn-primary disabled:opacity-40">
              {creating ? "Creating…" : "Create"}
            </button>
          </div>
        </section>
      ) : null}

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {TABS.map((item) => (
          <button key={item.value} type="button" className="pill-tab flex shrink-0 items-center gap-1.5" data-active={tab === item.value} onClick={() => setTab(item.value)}>
            <Icon name={item.icon} size={14} />
            {item.label}
          </button>
        ))}
      </div>

      {tab === "playlists" ? (
        <section>
          {playlists.loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="shimmer h-24 rounded-2xl" />
              ))}
            </div>
          ) : playlists.error ? (
            <ErrorState message={playlists.error} onRetry={playlists.reload} />
          ) : playlistRows.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {playlistRows.map((playlist) => (
                <div
                  key={playlist.id}
                  className="group relative flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-3 transition hover:border-lime/30 hover:bg-white/[0.06]"
                >
                  <Link href={`/library/${playlist.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <Cover src={playlist.cover} alt={playlist.name} id={String(playlist.id)} className="h-16 w-16" rounded="rounded-xl" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white group-hover:text-lime">{playlist.name}</span>
                      <span className="mt-1 line-clamp-2 block text-xs text-white/40">
                        {playlist.description || "Personal playlist"}
                      </span>
                      <span className="mt-1 block text-[10px] uppercase tracking-wider text-white/30">
                        {playlist.trackCount} tracks
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => deletePlaylist(playlist)}
                    className="icon-btn h-8 w-8 text-white/30 hover:text-red-300"
                    aria-label={`Delete ${playlist.name}`}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="flex min-h-[88px] items-center justify-center gap-2 rounded-2xl border border-dashed border-white/12 text-sm font-semibold text-white/40 transition hover:border-lime/40 hover:text-lime"
              >
                <Icon name="plus" size={17} /> Create playlist
              </button>
            </div>
          ) : (
            <EmptyState title="No playlists yet" description="Create a playlist, then add tracks from search, albums or Now Playing." />
          )}
        </section>
      ) : null}

      {tab === "liked" ? (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">Liked songs</h2>
              <p className="mt-0.5 text-xs text-white/40">{favoriteTracks.length} tracks saved</p>
            </div>
            {favoriteTracks.length ? (
              <button type="button" onClick={() => playQueue(favoriteTracks)} className="btn-primary px-4 py-2 text-xs">
                <Icon name="play" size={14} /> Play all
              </button>
            ) : null}
          </div>
          {favorites.loading ? (
            <RowSkeleton />
          ) : favorites.error ? (
            <ErrorState message={favorites.error} onRetry={favorites.reload} />
          ) : (
            <TrackList tracks={favoriteTracks} emptyLabel="Tap the heart on any track and it lands here." />
          )}
        </section>
      ) : null}

      {tab === "history" ? (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">Recently played</h2>
              <p className="mt-0.5 text-xs text-white/40">Every play is logged server-side.</p>
            </div>
            <div className="flex gap-2">
              {historyTracks.length ? (
                <button type="button" onClick={() => playQueue(historyTracks)} className="btn-primary px-4 py-2 text-xs">
                  <Icon name="play" size={14} /> Play all
                </button>
              ) : null}
              {historyTracks.length ? (
                <button type="button" onClick={clearHistory} className="btn-ghost px-4 py-2 text-xs">
                  <Icon name="trash" size={14} /> Clear
                </button>
              ) : null}
            </div>
          </div>
          {history.loading ? (
            <RowSkeleton />
          ) : history.error ? (
            <ErrorState message={history.error} onRetry={history.reload} />
          ) : (
            <TrackList tracks={historyTracks} emptyLabel="Nothing played yet. Start a track and it shows up here." />
          )}
        </section>
      ) : null}

      {tab === "stats" ? (
        <section className="space-y-5">
          {stats.loading ? (
            <RowSkeleton />
          ) : stats.error ? (
            <ErrorState message={stats.error} onRetry={stats.reload} />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { label: "Total plays", value: stats.data?.plays ?? 0, icon: "play" as const },
                  { label: "Time listened", value: formatLongDuration(stats.data?.seconds ?? 0), icon: "clock" as const },
                  { label: "Unique tracks", value: stats.data?.uniqueTracks ?? 0, icon: "disc" as const },
                ].map((item) => (
                  <div key={item.label} className="rounded-3xl border border-white/8 bg-white/[0.03] p-5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-lime/12 text-lime">
                      <Icon name={item.icon} size={17} />
                    </span>
                    <p className="mt-3 text-2xl font-bold text-white">{item.value}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-white/35">{item.label}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-3xl border border-white/8 bg-white/[0.02] p-4">
                  <h3 className="text-sm font-bold text-white">Top tracks</h3>
                  <div className="mt-3 space-y-1.5">
                    {(stats.data?.topTracks ?? []).length ? (
                      stats.data?.topTracks.map((track, index) => (
                        <div key={track.trackId} className={cn("flex items-center gap-3 rounded-xl px-2 py-1.5", index === 0 && "bg-lime/[0.06]")}>
                          <span className="w-4 text-center text-xs text-white/35">{index + 1}</span>
                          <Cover src={track.cover} alt={track.title} id={track.trackId} className="h-9 w-9" rounded="rounded-md" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-white">{track.title}</p>
                            <p className="truncate text-[10px] text-white/40">{track.artist}</p>
                          </div>
                          <span className="text-[10px] text-white/35">{track.plays} plays</span>
                        </div>
                      ))
                    ) : (
                      <p className="py-6 text-center text-xs text-white/35">No plays recorded yet.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-3xl border border-white/8 bg-white/[0.02] p-4">
                  <h3 className="text-sm font-bold text-white">Top artists</h3>
                  <div className="mt-3 space-y-1.5">
                    {(stats.data?.topArtists ?? []).length ? (
                      stats.data?.topArtists.map((artist, index) => (
                        <div key={artist.artist} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
                          <span className="w-4 text-center text-xs text-white/35">{index + 1}</span>
                          <Cover src={artist.cover} alt={artist.artist} id={artist.artist} className="h-9 w-9" rounded="rounded-full" />
                          <p className="min-w-0 flex-1 truncate text-xs font-semibold text-white">{artist.artist}</p>
                          <span className="text-[10px] text-white/35">{artist.plays} plays</span>
                        </div>
                      ))
                    ) : (
                      <p className="py-6 text-center text-xs text-white/35">Listen to something to build your stats.</p>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
