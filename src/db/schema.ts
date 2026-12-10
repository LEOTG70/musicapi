import {
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const playlists = pgTable("playlists", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  cover: text("cover").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const playlistTracks = pgTable(
  "playlist_tracks",
  {
    id: serial("id").primaryKey(),
    playlistId: integer("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    trackId: text("track_id").notNull(),
    title: text("title").notNull(),
    artist: text("artist").notNull().default(""),
    album: text("album").notNull().default(""),
    albumId: text("album_id").notNull().default(""),
    cover: text("cover").notNull().default(""),
    duration: integer("duration").notNull().default(0),
    audioUrl: text("audio_url").notNull().default(""),
    language: text("language").notNull().default(""),
    position: integer("position").notNull().default(0),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("playlist_tracks_playlist_idx").on(table.playlistId),
    uniqueIndex("playlist_tracks_unique").on(table.playlistId, table.trackId),
  ],
);

export const favorites = pgTable("favorites", {
  trackId: text("track_id").primaryKey(),
  title: text("title").notNull(),
  artist: text("artist").notNull().default(""),
  album: text("album").notNull().default(""),
  albumId: text("album_id").notNull().default(""),
  cover: text("cover").notNull().default(""),
  duration: integer("duration").notNull().default(0),
  audioUrl: text("audio_url").notNull().default(""),
  language: text("language").notNull().default(""),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
});

export const history = pgTable(
  "history",
  {
    id: serial("id").primaryKey(),
    trackId: text("track_id").notNull(),
    title: text("title").notNull(),
    artist: text("artist").notNull().default(""),
    album: text("album").notNull().default(""),
    albumId: text("album_id").notNull().default(""),
    cover: text("cover").notNull().default(""),
    duration: integer("duration").notNull().default(0),
    audioUrl: text("audio_url").notNull().default(""),
    language: text("language").notNull().default(""),
    playedAt: timestamp("played_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("history_played_at_idx").on(table.playedAt)],
);

export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    trackId: text("track_id").notNull(),
    author: text("author").notNull().default("Listener"),
    body: text("body").notNull(),
    likes: integer("likes").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("comments_track_idx").on(table.trackId)],
);
