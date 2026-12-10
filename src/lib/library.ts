import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { comments, favorites, history, playlistTracks, playlists } from "@/db/schema";
import type { LocalPlaylist, Track } from "@/lib/types";
import { searchSongs } from "@/lib/catalog";

export type TrackInput = {
  id?: string;
  trackId?: string;
  title: string;
  artist?: string;
  album?: string;
  albumId?: string;
  cover?: string;
  duration?: number;
  audioUrl?: string;
  language?: string;
};

function normalize(input: TrackInput) {
  return {
    trackId: (input.trackId ?? input.id ?? "").trim(),
    title: (input.title ?? "").trim(),
    artist: input.artist ?? "",
    album: input.album ?? "",
    albumId: input.albumId ?? "",
    cover: input.cover ?? "",
    duration: Math.max(0, Math.round(input.duration ?? 0)),
    audioUrl: input.audioUrl ?? "",
    language: input.language ?? "",
  };
}

function rowToTrack(row: {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  albumId: string;
  cover: string;
  duration: number;
  audioUrl: string;
  language: string;
}): Track {
  return {
    id: row.trackId,
    title: row.title,
    artist: row.artist,
    artistIds: [],
    album: row.album,
    albumId: row.albumId,
    cover: row.cover,
    duration: row.duration,
    audioUrl: row.audioUrl,
    language: row.language,
    year: "",
    playCount: 0,
    hasLyrics: false,
  };
}

/* ------------------------------- playlists ------------------------------- */

export async function listPlaylists(): Promise<LocalPlaylist[]> {
  const rows = await db
    .select({
      id: playlists.id,
      name: playlists.name,
      description: playlists.description,
      cover: playlists.cover,
      createdAt: playlists.createdAt,
      trackCount: sql<number>`count(${playlistTracks.id})::int`,
      firstCover: sql<string | null>`max(${playlistTracks.cover})`,
    })
    .from(playlists)
    .leftJoin(playlistTracks, eq(playlistTracks.playlistId, playlists.id))
    .groupBy(playlists.id)
    .orderBy(desc(playlists.updatedAt));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    cover: row.cover || row.firstCover || "",
    trackCount: row.trackCount,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function getPlaylistDetail(id: number) {
  const [playlist] = await db.select().from(playlists).where(eq(playlists.id, id)).limit(1);
  if (!playlist) return null;
  const rows = await db
    .select()
    .from(playlistTracks)
    .where(eq(playlistTracks.playlistId, id))
    .orderBy(playlistTracks.position, playlistTracks.id);
  return {
    playlist: {
      id: playlist.id,
      name: playlist.name,
      description: playlist.description,
      cover: playlist.cover || rows[0]?.cover || "",
      createdAt: playlist.createdAt.toISOString(),
      updatedAt: playlist.updatedAt.toISOString(),
    },
    tracks: rows.map((row) => rowToTrack(row)),
  };
}

export async function createPlaylist(input: { name: string; description?: string; cover?: string }) {
  const name = input.name.trim().slice(0, 80) || "Untitled playlist";
  const [created] = await db
    .insert(playlists)
    .values({
      name,
      description: (input.description ?? "").trim().slice(0, 240),
      cover: input.cover ?? "",
    })
    .returning();
  return created;
}

export async function renamePlaylist(id: number, input: { name?: string; description?: string }) {
  const values: { name?: string; description?: string; updatedAt: Date } = { updatedAt: new Date() };
  if (typeof input.name === "string" && input.name.trim()) values.name = input.name.trim().slice(0, 80);
  if (typeof input.description === "string") values.description = input.description.trim().slice(0, 240);
  const [updated] = await db.update(playlists).set(values).where(eq(playlists.id, id)).returning();
  return updated ?? null;
}

export async function deletePlaylist(id: number) {
  const [deleted] = await db.delete(playlists).where(eq(playlists.id, id)).returning();
  return Boolean(deleted);
}

export async function addTrackToPlaylist(playlistId: number, input: TrackInput) {
  const track = normalize(input);
  if (!track.trackId || !track.title) throw new Error("A track id and title are required.");
  const [existing] = await db
    .select({ id: playlistTracks.id })
    .from(playlistTracks)
    .where(and(eq(playlistTracks.playlistId, playlistId), eq(playlistTracks.trackId, track.trackId)))
    .limit(1);
  if (existing) return { duplicate: true as const };
  const [{ maxPosition }] = await db
    .select({ maxPosition: sql<number>`coalesce(max(${playlistTracks.position}), 0)::int` })
    .from(playlistTracks)
    .where(eq(playlistTracks.playlistId, playlistId));
  await db.insert(playlistTracks).values({ ...track, playlistId, position: maxPosition + 1 });
  await db.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlistId));
  return { duplicate: false as const };
}

export async function removeTrackFromPlaylist(playlistId: number, trackId: string) {
  const [deleted] = await db
    .delete(playlistTracks)
    .where(and(eq(playlistTracks.playlistId, playlistId), eq(playlistTracks.trackId, trackId)))
    .returning();
  await db.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlistId));
  return Boolean(deleted);
}

export async function reorderPlaylistTracks(playlistId: number, orderedTrackIds: string[]) {
  if (!Array.isArray(orderedTrackIds) || !orderedTrackIds.length) return false;
  await db.transaction(async (tx) => {
    for (let index = 0; index < orderedTrackIds.length; index += 1) {
      await tx
        .update(playlistTracks)
        .set({ position: index })
        .where(
          and(eq(playlistTracks.playlistId, playlistId), eq(playlistTracks.trackId, orderedTrackIds[index])),
        );
    }
    await tx.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlistId));
  });
  return true;
}

/* ------------------------------- favorites ------------------------------- */

export async function listFavorites(): Promise<Track[]> {
  const rows = await db.select().from(favorites).orderBy(desc(favorites.addedAt));
  return rows.map((row) => rowToTrack(row));
}

export async function addFavorite(input: TrackInput) {
  const track = normalize(input);
  if (!track.trackId || !track.title) throw new Error("A track id and title are required.");
  await db
    .insert(favorites)
    .values({ ...track, addedAt: new Date() })
    .onConflictDoUpdate({
      target: favorites.trackId,
      set: { ...track, addedAt: new Date() },
    });
  return track.trackId;
}

export async function removeFavorite(trackId: string) {
  const [deleted] = await db.delete(favorites).where(eq(favorites.trackId, trackId)).returning();
  return Boolean(deleted);
}

/* -------------------------------- history -------------------------------- */

export async function listHistory(limit = 50): Promise<(Track & { playedAt: string })[]> {
  const rows = await db.select().from(history).orderBy(desc(history.playedAt)).limit(limit);
  return rows.map((row) => ({ ...rowToTrack(row), playedAt: row.playedAt.toISOString() }));
}

export async function recordPlay(input: TrackInput) {
  const track = normalize(input);
  if (!track.trackId || !track.title) throw new Error("A track id and title are required.");
  await db.insert(history).values({ ...track, playedAt: new Date() });
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(history);
  if (total > 500) {
    await db.delete(history).where(
      sql`${history.id} in (select id from history order by played_at asc limit ${total - 500})`,
    );
  }
  return true;
}

export async function clearHistory() {
  await db.delete(history);
  return true;
}

export async function getListeningStats() {
  const [totals] = await db
    .select({
      plays: sql<number>`count(*)::int`,
      seconds: sql<number>`coalesce(sum(${history.duration}), 0)::int`,
      uniqueTracks: sql<number>`count(distinct ${history.trackId})::int`,
    })
    .from(history);

  const topTracks = await db
    .select({
      trackId: history.trackId,
      title: history.title,
      artist: history.artist,
      cover: history.cover,
      plays: sql<number>`count(*)::int`,
    })
    .from(history)
    .groupBy(history.trackId, history.title, history.artist, history.cover)
    .orderBy(desc(sql`count(*)`))
    .limit(5);

  const topArtists = await db
    .select({
      artist: history.artist,
      plays: sql<number>`count(*)::int`,
      cover: sql<string>`max(${history.cover})`,
    })
    .from(history)
    .where(sql`${history.artist} <> ''`)
    .groupBy(history.artist)
    .orderBy(desc(sql`count(*)`))
    .limit(5);

  return {
    plays: totals?.plays ?? 0,
    seconds: totals?.seconds ?? 0,
    uniqueTracks: totals?.uniqueTracks ?? 0,
    topTracks,
    topArtists,
  };
}

/* -------------------------------- comments ------------------------------- */

export async function listComments(trackId: string) {
  const rows = await db
    .select()
    .from(comments)
    .where(eq(comments.trackId, trackId))
    .orderBy(desc(comments.createdAt))
    .limit(50);
  return rows.map((row) => ({
    id: row.id,
    author: row.author,
    body: row.body,
    likes: row.likes,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function addComment(trackId: string, author: string, body: string) {
  const [created] = await db
    .insert(comments)
    .values({
      trackId,
      author: author.trim().slice(0, 40) || "Listener",
      body: body.trim().slice(0, 600),
    })
    .returning();
  return created;
}

export async function likeComment(id: number) {
  const [updated] = await db
    .update(comments)
    .set({ likes: sql`${comments.likes} + 1` })
    .where(eq(comments.id, id))
    .returning();
  return updated ?? null;
}

/* --------------------------------- seeds --------------------------------- */

let seedPromise: Promise<void> | null = null;

async function seed(): Promise<void> {
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(playlists);
  if (total > 0) return;

  const starters = [
    {
      name: "MusicAPI Essentials",
      description: "The tracks that define the MusicAPI listening room.",
      query: "arijit singh hits",
      cover: "",
    },
    {
      name: "Late Night Drive",
      description: "Slow lights, long roads, low volume.",
      query: "lofi chill",
      cover: "",
    },
    {
      name: "Weekend Energy",
      description: "High tempo, no skips.",
      query: "dance party hits",
      cover: "",
    },
  ];

  for (const starter of starters) {
    const [created] = await db
      .insert(playlists)
      .values({ name: starter.name, description: starter.description })
      .returning();
    if (!created) continue;
    let tracks: Track[] = [];
    try {
      tracks = (await searchSongs(starter.query, 8)).filter((track) => track.audioUrl).slice(0, 6);
    } catch {
      tracks = [];
    }
    if (tracks.length) {
      await db.insert(playlistTracks).values(
        tracks.map((track, index) => ({
          playlistId: created.id,
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album,
          albumId: track.albumId,
          cover: track.cover,
          duration: Math.round(track.duration),
          audioUrl: track.audioUrl,
          language: track.language,
          position: index,
        })),
      );
      await db.update(playlists).set({ cover: tracks[0].cover }).where(eq(playlists.id, created.id));
    }
  }
}

export function ensureSeedPlaylists(): Promise<void> {
  if (!seedPromise) {
    seedPromise = seed().catch((error) => {
      seedPromise = null;
      console.error("seed failed", error);
    });
  }
  return seedPromise;
}
